(() => {
  const { DOD_API: api, DOD_CONFIG: cfg, DOD_QUESTIONS: questions, DOD_GENDERS: genders, DOD_FACE: face, h, euros } = window;
  const main = document.querySelector('main');
  let me = null; // { email, profile, ticket, price, selfieUrl } once logged in
  let loginEmail = '';

  const toHash = (path) => '#' + path.slice(1).replace('/', '-'); // '/q/3' becomes '#q-3'
  const go = (path) => { if (location.hash === toHash(path)) render(); else location.hash = toHash(path); };
  const link = (path, text, cls) => h('a', { href: toHash(path), class: cls }, text);
  const profile = () => me?.profile ?? {};

  // ---- what is still missing, in the order we ask for it
  // Under 22s and over 22s are never matched; 22-year-olds can go either way.
  // Also enforced in the database (age_groups).
  const ageRule = 'We never match under 22s with over 22s. If you’re 22, you can match with either.';
  const ageGroup = (a) => [a > 22 ? 22 : 18, a < 22 ? 22 : 99];
  // New texts ask everyone again: consent only counts for the wording that was shown.
  const currentTexts = () => profile().terms_version === cfg.termsVersion;
  const consentDone = () => !!(currentTexts() && profile().terms_accepted_at && profile().matching_consent_at);
  const aboutDone = () => {
    const p = profile();
    return !!(p.first_name && p.age && p.gender && (p.gender !== 'self_describe' || p.gender_text)
      && p.open_to?.length && p.age_min && p.age_max);
  };
  const firstOpenQuestion = () => questions.findIndex((q) => !profile().answers?.[q.id]);
  const nextStep = () => {
    if (!consentDone()) return '/consent';
    if (!aboutDone()) return '/about';
    if (!me.selfieUrl) return '/selfie';
    if (profile().photo_ok == null) return '/photos';
    const q = firstOpenQuestion();
    if (q >= 0) return `/q/${q + 1}`;
    return me.ticket ? '/me' : '/answers';
  };

  const save = async (patch) => { me.profile = await api.saveProfile(patch, !!me.profile); };

  const messages = {
    profile_incomplete: 'Something is still missing. Check your answers and selfie.',
    signups_closed: 'Sign-ups are closed right now. Your profile is saved.',
    not_allowed: 'This account can’t join. Email us if you think that’s wrong.',
  };
  const explain = (err) => {
    const text = String(err?.message ?? err);
    const known = Object.keys(messages).find((k) => text.includes(k));
    if (known) return messages[known];
    if (/rate limit|security purposes/i.test(text)) return 'Too many tries. Wait a minute, then try again.';
    if (/invalid login credentials/i.test(text)) return 'Wrong email or password. You can set a new password below.';
    if (err?.code === 'weak_password') return 'That password is too easy to guess. Try a longer one.';
    if (/reauthenticat/i.test(text)) return 'To change your password, log out first. Then choose “Forgot your password” on the log in page.';
    if (/expired|invalid/i.test(text) && /token|otp/i.test(text)) return 'That code is wrong or expired. Ask for a new one.';
    console.error(err);
    return 'That didn’t work. Check your connection and try again.';
  };

  // A form that locks while it saves and shows what went wrong underneath.
  const form = (submitLabel, onSubmit, ...body) => {
    const error = h('p', { class: 'error', role: 'alert' });
    const button = h('button', { class: 'primary', type: 'submit' }, submitLabel);
    return h('form', {
      noValidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        error.textContent = '';
        button.disabled = true;
        try {
          const problem = await onSubmit(e.target);
          if (problem) error.textContent = problem;
        } catch (err) { error.textContent = explain(err); }
        button.disabled = false;
        if (error.textContent) error.scrollIntoView({ block: 'nearest' });
      },
    }, ...body, error, button);
  };

  const choice = (type, name, value, label, checked, onchange) =>
    h('label', { class: 'choice' }, h('input', { type, name, value, checked, onchange }), h('span', {}, label));
  const checkbox = (name, checked, ...label) =>
    h('label', { class: 'tick' }, h('input', { type: 'checkbox', name, checked }), h('span', {}, ...label));
  const field = (label, input, hint) => {
    const id = input.name;
    input.id = id;
    if (hint) input.setAttribute('aria-describedby', id + '-hint');
    return h('div', { class: 'field' }, h('label', { htmlFor: id }, label), input,
      hint && h('p', { class: 'hint', id: id + '-hint' }, hint));
  };
  const number = (name, value) =>
    h('input', { name, type: 'number', inputMode: 'numeric', min: 18, max: 99, value: value ?? '' });
  const validEmail = (email) => /^\S+@\S+\.\S+$/.test(email);
  const emailInput = () => h('input', { name: 'email', type: 'email', autocomplete: 'username', value: loginEmail });
  const minPassword = 10; // keep the same as Supabase, Authentication, minimum password length
  const showPassword = (input) => h('label', { class: 'tick' },
    h('input', { type: 'checkbox', onchange: (e) => { input.type = e.target.checked ? 'text' : 'password'; } }), h('span', {}, 'Show password'));
  const askEmail = (title, intro, ...links) => {
    const email = emailInput();
    return screen(title, intro, form('Send me a code', async () => {
      loginEmail = email.value.trim();
      if (!validEmail(loginEmail)) return 'Enter your email address.';
      await api.sendCode(loginEmail);
      go('/code');
    }, field('Email', email)), ...links);
  };
  const age = (f, name) => { const n = Number(f.elements[name].value); return Number.isInteger(n) ? n : NaN; };

  // ---- screens
  const screens = {
    ''() {
      return h('div', { class: 'landing' },
        h('header', { class: 'hero' },
          h('h1', { class: 'title' }, 'Date or Die'),
          cfg.nightDate && h('p', { class: 'when' }, cfg.nightDate, cfg.nightHours && h('span', {}, `Starts ${cfg.nightHours.split(' to ')[0]}`)),
          h('p', { class: 'lede' }, 'Tired of dating apps? Take your fate into your own hands.'),
          h('p', { class: 'body' }, 'Date or Die is a high stakes dating game for singles of all orientations and identities. The game is played in person, once a month in De Fik Garden in Amsterdam. Most will not make it out alive, but the afterlife is just as fun.'),
          link(me ? nextStep() : '/join', me ? 'Continue' : 'Sign up', 'primary'),
          !me && link('/login', 'Log in', 'quiet')),
        h('section', {},
          h('h2', {}, 'What it is'),
          h('p', { class: 'body' }, 'You answer a series of questions and we rank everyone in the crowd who fits you, strongest match first. You can pursue as many as you like during the first hunt but the clock is ticking, and the bell rings early once enough couples have formed. Dating involves commitment, this game will test your ability to do so.'),
          h('p', { class: 'body' }, 'If you don’t commit to anyone in the Dating Pool before the cutoff, you get one second chance. After that you “die”, receive your Last Rites (a free shot) and get to party in the Dead Pool, along with the rest of the dead. Who knows, your soulmate might be joining you.'),
          h('p', { class: 'body' }, 'This is speed dating without the formality. We give you just enough time to get that first impression. Throughout the evening, if you’re lucky, you get a chance to continue your date or you can bail and join the party.')),
        h('section', {},
          h('h2', {}, 'How the night works'),
          h('ol', { class: 'steps' },
            ...[
              ['Arrive', 'We check your ID at the door, verify you are the same person who registered, and give you a wristband and a number to wear on your front and back. Check-in closes 30 mins after the start of the event so we only match the people who actually show up.'],
              ['Meet your matches', 'Once check-in closes, your phone shows a ranked list of numbers and each one belongs to someone in the crowd. You have half an hour at most to chat with whoever you like, and you tap yes, maybe or no in private. If you both say yes, you’re off the list for everyone else and head into the temple when the bell rings. If not, you get a second, shorter hunt.'],
              ['Enter the temple', 'A small, intimate structure in the middle of the garden where you can talk in peace and get out of the cold. At the end of the round you split up and each decide alone. One no kills you both. That’s life, babe. Try again next time.'],
              ['Survive the courtyard', 'Couples who commit go on one last date of 15 minutes, with the option to bail at the end. If there’s little chemistry, no one is forced to continue.'],
              ['Join the party', 'However far you get, you can end the night in the Dead Pool with a DJ, a bar and everyone who died before you.'],
            ].map(([t, d]) => h('li', {}, h('h3', {}, t), h('p', {}, d))))),
        h('section', {},
          h('h2', {}, 'Who it’s for'),
          h('p', { class: 'body' }, 'Date or Die is for single people of 18 and older who would like to meet someone in person, and understand that they won’t always make a match. All orientations and identities are welcome in one shared night, and we match you by who you’re open to dating.'),
          h('p', { class: 'body' }, 'The game pairs people one to one, so it suits you best if you’re looking to date one person at a time (even if that’s only for now).')),
        h('section', {},
          h('h2', {}, 'Tickets'),
          h('ul', { class: 'points' },
            h('li', {}, h('strong', {}, '€25'), ' for the first 40 people who pay, then ', h('strong', {}, '€30'), '. Signing up doesn’t hold the early price.'),
            h('li', {}, 'Your ticket covers the matching, the party and your Last Rites shot, with a 0.0 version if you don’t drink.'),
            h('li', {}, 'The Dead Pool will be indoors and mixed with non-event guests but you can always tell who came to play by their wristband.'),
            h('li', {}, cfg.nightDate
              ? `The first event of this monthly series will be ${cfg.nightDate}${cfg.nightHours ? `, ${cfg.nightHours},` : ''} at De Fik Garden.`
              : 'The date of the first event in this monthly series will be announced soon.'),
            h('li', {}, 'We don’t refund a change of mind, but you can pass your ticket to a friend up to 48 hours before. If we cancel, you get your money back.'))),
        h('section', {},
          h('h2', {}, 'Questions'),
          h('div', { class: 'steps' },
            ...[
              ['What if I don’t get a match?', 'You go straight to the party, along with most of the people you came to meet. We do our best to find you a match, but the date is up to you and the other person. You can only pay once at least three people on the list fit you. If too many of them don’t show up, we widen your list a little: your age range first, then smoking, drugs and nightlife, then kids. Never the gender you’re open to.'],
              ['Can I come with a friend?', 'Yes, but you each need your own profile and ticket. (If your answers fit, we might match you with each other.)'],
              ['What do my matches see?', 'Your number on a ranked list. Being on someone’s list does tell them that you’re open to dating them. We never show anyone your answers. Your selfie is only for the organizers and door staff, to check that it’s you.'],
              ['Is there an age limit?', '18 and older, with a valid photo ID. We never match guests under 22 with guests over 22. If you’re 22, you can match with either.'],
              ['What if I’m late?', 'If you arrive after check-in closes, you miss the matching but you can still join the party. There are no refunds for late arrivals.'],
              ['Will there be photos?', 'There may be event photography. We only photograph you so you can be recognized if you said yes when you signed up. You can change your answer at any time in your account.'],
              ['What if it rains?', 'Part of the night is outdoors and it’s February, so dress for cold and rain. We carry on in bad weather, unless it isn’t safe.'],
              ['What if something feels off?', ['You can say no at any point. No means no, and silence means no. Tell anyone on staff and we act on it. Anyone in violation of our ',
                h('a', { href: 'terms.html#guidelines' }, 'participation guidelines'), ' will be banned from future events.']],
            ].map(([t, d]) => h('div', {}, h('h3', {}, t), h('p', {}, d)))),
          !me && link('/join', 'Sign up', 'primary'),
          !cfg.paymentLinks.early && h('p', { class: 'hint' }, 'Tickets aren’t on sale yet. We’ll email you when they are.')));
    },

    login() {
      const email = emailInput();
      const password = h('input', { name: 'password', type: 'password', autocomplete: 'current-password' });
      return screen('Log in', null,
        form('Log in', async () => {
          loginEmail = email.value.trim();
          if (!validEmail(loginEmail)) return 'Enter your email address.';
          if (!password.value) return 'Enter your password.';
          await api.signIn(loginEmail, password.value);
          me = await api.loadMe();
          go(nextStep());
        }, field('Email', email), field('Password', password), showPassword(password)),
        link('/reset', 'Forgot your password, or don’t have one yet?', 'quiet'),
        link('/join', 'New here? Sign up', 'quiet'));
    },

    // Signing up and resetting are the same steps: prove the email is yours, then choose a password.
    join: () => askEmail('Sign up', 'We email you a code to check it’s you. Then you choose a password.',
      link('/login', 'Already signed up? Log in', 'quiet')),
    reset: () => askEmail('Set a new password', 'We email you a code to check it’s you. Then you choose a new password.',
      link('/login', 'Back to log in', 'quiet')),

    code() {
      if (!loginEmail) return redirect('/login');
      const code = h('input', { name: 'code', inputMode: 'numeric', autocomplete: 'one-time-code', class: 'code' });
      return screen('Check your email', `We sent a code and a link to ${loginEmail}. Type the code, or open the link on this phone.`,
        form('Continue', async () => {
          const token = code.value.replace(/\D/g, '');
          if (token.length < 6) return 'Enter the code from the email.';
          await api.verifyCode(loginEmail, token);
          me = await api.loadMe();
          go('/password');
        }, field('Code', code)),
        link('/reset', 'Use another email or get a new code', 'quiet'));
    },

    password() {
      const password = h('input', { name: 'password', type: 'password', autocomplete: 'new-password' });
      return screen('Choose a password', 'You log in with this from now on.',
        form('Save password', async () => {
          if (password.value.length < minPassword) return `Use at least ${minPassword} characters.`;
          await api.setPassword(password.value);
          go(nextStep());
        },
        // Tells password managers which account this is.
        h('input', { type: 'email', name: 'username', autocomplete: 'username', value: me.email, readOnly: true, hidden: true }),
        field('Password', password, `At least ${minPassword} characters. Use one you don’t use anywhere else.`), showPassword(password)));
    },

    consent() {
      const p = profile();
      return screen('Before we start', null,
        form('Continue', async (f) => {
          if (!f.elements.terms.checked || !f.elements.matching.checked) return 'The first two boxes are needed to take part.';
          await save({
            terms_accepted_at: new Date().toISOString(), terms_version: cfg.termsVersion,
            matching_consent_at: new Date().toISOString(),
            news_opt_in_at: f.elements.news.checked ? new Date().toISOString() : null,
          });
          go(nextStep());
        },
        checkbox('terms', currentTexts() && !!p.terms_accepted_at, 'I’m 18+, the details I give are true, and I agree to the ',
          h('a', { href: 'terms.html', target: '_blank' }, 'Event terms'), '. I’ve read the ',
          h('a', { href: 'privacy.html', target: '_blank' }, 'Privacy text'), '.'),
        checkbox('matching', currentTexts() && !!p.matching_consent_at, 'I give Rites Studio explicit consent to use my gender, who I’m open to dating (which can reveal my sexual orientation) and my answers, including those on drugs, smoking and alcohol, to match me at Date or Die. Guests who fit me see my number on their list, which tells them I’m open to dating them. I can withdraw this at any time in My account.'),
        checkbox('news', !!p.news_opt_in_at, 'Email me about future Date or Die nights. (Optional)')));
    },

    about() {
      if (!consentDone()) return redirect('/consent');
      const p = profile();
      const describe = field('In your own words', h('input', { name: 'gender_text', maxLength: 60, value: p.gender_text ?? '' }));
      describe.hidden = p.gender !== 'self_describe';
      return screen('About you', null,
        form(me.ticket ? 'Save' : 'Continue', async (f) => {
          const first_name = f.elements.first_name.value.trim();
          const gender = f.elements.gender.value;
          const gender_text = gender === 'self_describe' ? f.elements.gender_text.value.trim() : null;
          const open_to = [...f.querySelectorAll('[name=open_to]:checked')].map((i) => i.value);
          const [a, lo, hi] = ['age', 'age_min', 'age_max'].map((n) => age(f, n));
          if (!first_name) return 'Enter your first name.';
          if (!f.elements.age.value) return 'Enter your age.';
          if (a < 18) return 'Date or Die is 18+.';
          if (!(a <= 99)) return 'Check your age.';
          if (!gender) return 'Pick your gender.';
          if (gender === 'self_describe' && !gender_text) return 'Describe your gender in your own words.';
          if (!open_to.length) return 'Pick at least one under “Open to dating”.';
          if (!(lo >= 18 && hi <= 99 && lo <= hi)) return 'Check your preferred age range: 18 or older, lowest first.';
          const [from, to] = ageGroup(a);
          if (lo < from || hi > to) return `Your age range can go from ${from} to ${to}. ${ageRule}`;
          await save({ first_name, age: a, gender, gender_text, open_to, age_min: lo, age_max: hi });
          go(nextStep());
        },
        field('First name', h('input', { name: 'first_name', autocomplete: 'given-name', maxLength: 60, value: p.first_name ?? '' })),
        field('Your age', number('age', p.age),
          'We check ID at the door. Wrong age or a fake identity means no entry, no refund, and no future nights.'),
        h('fieldset', {}, h('legend', {}, 'Your gender'),
          Object.entries(genders).map(([k, v]) => choice('radio', 'gender', k, v, p.gender === k,
            () => { describe.hidden = k !== 'self_describe'; })), describe),
        h('fieldset', {}, h('legend', {}, 'Open to dating'),
          Object.entries(genders).map(([k, v]) => choice('checkbox', 'open_to', k, v, p.open_to?.includes(k)))),
        h('fieldset', { class: 'range' }, h('legend', {}, 'Preferred age range'),
          field('Min', number('age_min', p.age_min)), field('Max', number('age_max', p.age_max)),
          h('p', { class: 'hint' }, ageRule))));
    },

    selfie() {
      if (!consentDone()) return redirect('/consent');
      face.load().catch(() => {}); // a few MB, so start now; a failure shows when the camera opens
      let blob = null;
      let live = false;
      const photo = h('img', { class: 'selfie', alt: 'Your selfie', src: me.selfieUrl ?? '', hidden: !me.selfieUrl });
      const video = h('video', { class: 'selfie live', muted: true, playsInline: true, autoplay: true, hidden: true });
      const guide = h('p', { class: 'guide', role: 'status' });
      const problem = h('p', { class: 'error', role: 'alert' });
      const button = h('button', { type: 'button', class: 'secondary' }, me.selfieUrl ? 'Retake selfie' : 'Open camera');
      const show = (on) => {
        live = on;
        video.hidden = !on;
        photo.hidden = on || !photo.getAttribute('src');
        button.hidden = on;
        button.disabled = false;
      };
      const say = (text) => { if (guide.textContent !== text) guide.textContent = text; };
      button.addEventListener('click', async () => {
        button.form.querySelectorAll('.error').forEach((e) => { e.textContent = ''; });
        button.disabled = true;
        try {
          const stream = await startCamera(video);
          if (!stream) return; // left the page while the browser was asking
          show(true);
          say('One moment…');
          let clearSince = 0;
          const blinked = await face.waitForBlink(video, {
            active: () => camera === stream,
            onState: (state) => {
              clearSince = state === 'ok' ? clearSince || Date.now() : 0;
              say(state !== 'ok' ? faceGuide[state]
                : Date.now() - clearSince < 8000 ? 'Got you. Now blink.' : 'Blink slowly, or open your mouth wide and close it.');
            },
          });
          if (!blinked) return;
          blob = await snap(video);
          photo.src = URL.createObjectURL(blob);
          button.textContent = 'Retake selfie';
          say('Got it. Happy with this one?');
        } catch (err) { problem.textContent = cameraProblem(err); say(''); }
        stopCamera();
        show(false);
      });
      return screen('Take a selfie',
        'Look into the camera and blink. It takes the photo by itself. Only organisers and door staff see it, to check it’s you at the door. Never shown to other guests, never posted. Saved to your profile for future nights.',
        form(me.ticket ? 'Save' : 'Continue', async () => {
          if (live) return 'No selfie yet. Follow the line under the picture.';
          if (!blob && !me.selfieUrl) return 'Take a selfie to continue.';
          if (blob) me.selfieUrl = await api.uploadSelfie(blob);
          go(nextStep());
        }, video, photo, guide, button, problem));
    },

    photos() {
      if (!consentDone()) return redirect('/consent');
      const { photo_ok } = profile();
      return screen('Photos on the night', 'Can we photograph or film you so you can be recognised, for our website and social media? A no changes nothing about your night, and you can change your answer at any time in My account.',
        form(me.ticket ? 'Save' : 'Continue', async (f) => {
          const answer = f.elements.photos.value;
          if (!answer) return 'Pick yes or no.';
          await save({ photo_ok: answer === 'yes' });
          go(nextStep());
        }, h('div', { class: 'options', role: 'radiogroup', 'aria-label': 'Photos' },
          choice('radio', 'photos', 'yes', 'Yes, you can show my face', photo_ok === true),
          choice('radio', 'photos', 'no', 'No, keep my face out of it', photo_ok === false))));
    },

    q(n) {
      const i = Number(n) - 1;
      const q = questions[i];
      if (!q) return redirect('/answers');
      if (!consentDone()) return redirect('/consent');
      const answers = { ...profile().answers };
      const strikes = { ...profile().strikes };
      const returning = firstOpenQuestion() < 0; // editing: go back to the overview
      const flip = h('div', { class: 'flip' });

      // Dealbreakers keep the order they were picked in. Picking the last open option frees the first pick.
      const drawFlip = () => {
        flip.replaceChildren();
        if (!q.dealbreakers || !answers[q.id]) return;
        const boxes = Object.entries(q.options).map(([k, v]) =>
          choice('checkbox', 'dealbreaker', k, v, strikes[q.id]?.includes(k), (e) => {
            let picked = (strikes[q.id] ?? []).filter((x) => x !== k);
            if (e.target.checked) picked.push(k);
            if (picked.length === Object.keys(q.options).length) picked = picked.slice(1);
            if (picked.length) strikes[q.id] = picked; else delete strikes[q.id];
            flip.querySelectorAll('input').forEach((i) => { i.checked = picked.includes(i.value); });
          }));
        flip.append(
          h('h2', { id: 'flip-label' }, 'In a partner'),
          h('p', { class: 'hint', id: 'flip-hint' }, 'Select any dealbreakers'),
          h('div', { class: 'options dealbreakers', role: 'group', 'aria-labelledby': 'flip-label flip-hint' }, boxes));
      };
      drawFlip();

      return h('div', { class: 'screen' },
        h('div', { class: 'progress' },
          h('span', {}, `${i + 1} / ${questions.length}`),
          h('progress', { max: questions.length, value: i + 1, 'aria-label': 'Questions done' })),
        q.topic && h('p', { class: 'topic' }, q.topic),
        h('h1', { id: 'question' }, q.text),
        form(returning ? 'Save' : 'Next', async () => {
          if (!answers[q.id]) return 'Pick one answer.';
          await save({ answers, strikes });
          go(returning ? '/answers' : nextStep());
        },
        h('div', { class: 'options', role: 'radiogroup', 'aria-labelledby': 'question' },
          Object.entries(q.options).map(([k, v]) => choice('radio', 'answer', k, v, answers[q.id] === k, () => {
            const first = !answers[q.id];
            answers[q.id] = k;
            if (first) drawFlip();
          }))),
        flip),
        returning ? link('/answers', 'Back without saving', 'quiet')
          : i > 0 && link(`/q/${i}`, 'Previous', 'quiet'));
    },

    answers() {
      if (nextStep() !== '/answers' && nextStep() !== '/me') return redirect(nextStep());
      const p = profile();
      const row = (path, label, value, struck) => h('li', {}, h('a', { href: toHash(path) },
        h('span', { class: 'label' }, label), h('span', {}, value),
        struck?.map((s) => h('span', { class: 'struck' }, s))));
      const list = h('ul', { class: 'review' },
        row('/about', 'About you', `${p.first_name}, ${p.age}, ${p.gender === 'self_describe' ? p.gender_text : genders[p.gender]}`),
        row('/about', 'Open to dating', `${p.open_to.map((g) => genders[g]).join(', ')}, ${p.age_min} to ${p.age_max}`),
        row('/selfie', 'Selfie', h('img', { class: 'thumb', src: me.selfieUrl, alt: 'Your selfie' })),
        questions.map((q, i) => row(`/q/${i + 1}`, q.topic || q.text, q.options[p.answers[q.id]], p.strikes[q.id]?.map((k) => q.options[k]))));
      return screen('Your answers', 'Tap a line to change it.', list,
        me.ticket ? link('/me', 'Back to my account', 'primary')
          : form('Finish sign-up', async () => { Object.assign(me, await api.completeSignup()); go('/me'); }));
    },

    me() {
      const t = me.ticket;
      const p = profile();
      const price = t?.status === 'paid' ? t : me.price;
      const pay = price && cfg.paymentLinks[price.tier];
      const status = h('p', { class: 'hint', role: 'status' });
      const attempt = (fn) => async () => {
        status.textContent = '';
        try { await fn(); } catch (err) { status.textContent = explain(err); }
      };
      return h('div', { class: 'screen' },
        me.selfieUrl && h('img', { class: 'thumb', src: me.selfieUrl, alt: 'Your selfie' }),
        h('h1', {}, p.first_name ? `Hello, ${p.first_name}` : 'My account'),
        h('p', { class: 'hint' }, me.email),
        t ? h('section', { class: 'ticket' },
          h('p', { class: 'price' }, euros(price.price_cents)),
          t.status === 'paid'
            ? [h('p', {}, 'Paid. You’re in. We’ll email you the details.'), h('a', { class: 'primary', href: 'night.html' }, 'My ticket for the door')]
            : [
              h('p', {}, price.tier === 'early' ? 'Early bird, for the first 40 to pay. After that it’s €30.' : 'The early bird places are gone.'),
              !me.fits ? h('p', {}, 'We open payment for you once at least three people on the list fit you. Come back here, this page keeps checking.')
                : pay ? h('a', { class: 'primary', href: pay, rel: 'noopener' }, `Pay ${euros(price.price_cents)}`)
                : h('p', { class: 'hint' }, 'Payment opens soon. We’ll email you.'),
              h('p', { class: 'hint' }, cfg.nightDate ? `For ${cfg.nightDate}. ` : '', 'No refund if you change your mind. See the ',
                h('a', { href: 'terms.html', target: '_blank' }, 'Event terms'), '.'),
            ])
          : link(nextStep(), 'Finish sign-up', 'primary'),
        h('nav', { class: 'menu', 'aria-label': 'Account' },
          firstOpenQuestion() < 0 && link('/answers', 'Change my answers'),
          me.selfieUrl && link('/selfie', 'Retake my selfie'),
          p.photo_ok != null && link('/photos', `Photos of me: ${p.photo_ok ? 'yes' : 'no'}. Change`),
          me.profile && h('button', { type: 'button', onclick: attempt(async () => {
            await save({ news_opt_in_at: p.news_opt_in_at ? null : new Date().toISOString() });
            render();
          }) }, p.news_opt_in_at ? 'Stop emails about future nights' : 'Email me about future nights'),
          me.profile && h('button', { type: 'button', onclick: download }, 'Download my data'),
          p.matching_consent_at && link('/withdraw', 'Withdraw matching consent'),
          link('/password', 'Change my password'),
          h('button', { type: 'button', onclick: attempt(async () => { await api.signOut(); me = null; go(''); }) }, 'Log out'),
          link('/delete', 'Delete my account', 'danger')),
        status);
    },

    withdraw() {
      return screen('Withdraw matching consent',
        'We erase your gender, your 13 answers and who you’re open to dating. Without them we can’t match you, and an unpaid place is released. Your account stays.',
        me.ticket?.status === 'paid' && h('p', { class: 'warning' }, 'You have a paid ticket. Until 48 hours before the night you can choose a full refund, or come for the party only. For a refund, email ', privacyMail(), '.'),
        form('Withdraw and erase', async () => {
          await save({ matching_consent_at: null, gender: null, gender_text: null });
          me = await api.loadMe();
          go('/me');
        }), link('/me', 'Keep everything', 'quiet'));
    },

    delete() {
      const paid = me.ticket?.status === 'paid';
      return screen('Delete my account', 'Removes your profile, answers and selfie. This can’t be undone.',
        paid && h('p', { class: 'warning' }, 'You have a paid ticket. Deleting gives up your place. Want a refund? Email ', privacyMail(), ' first, at least 48 hours before the night.'),
        form('Delete everything', async () => { await api.deleteAccount(); me = null; go('/deleted'); }),
        link('/me', 'Keep my account', 'quiet'));
    },

    deleted() {
      return screen('You’re gone', 'Your profile, answers and selfie are deleted.', link('', 'Back to the start', 'quiet'));
    },
  };

  const screen = (title, intro, ...body) =>
    h('div', { class: 'screen' }, h('h1', {}, title), intro && h('p', { class: 'intro' }, intro), ...body);
  const privacyMail = () => h('a', { href: 'mailto:privacy@dateordie.org' }, 'privacy@dateordie.org');
  const redirect = (path) => { location.replace(toHash(path)); return null; };

  const download = async () => {
    const { profile: p, ticket, email } = me;
    const night = await api.myNight().catch(() => null);
    const file = new Blob([JSON.stringify({ email, profile: p, ticket, night }, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(file), download: 'date-or-die-my-data.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // Live camera only: there is no file picker, so an old or borrowed photo can't be chosen.
  let camera = null;
  const stopCamera = () => { camera?.getTracks().forEach((t) => t.stop()); camera = null; };
  const startCamera = async (video) => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera access');
    const page = location.hash;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } },
    });
    if (location.hash !== page) { stream.getTracks().forEach((t) => t.stop()); return null; } // left while the browser was asking
    camera = stream;
    video.srcObject = stream;
    await video.play();
    return stream;
  };
  const faceGuide = {
    none: 'We can’t see a face. Uncover the camera and find some light.',
    many: 'We see more than one face. Just you, please.',
    far: 'Come a little closer, with your whole face in the picture.',
  };
  const cameraProblem = (err) => {
    if (err.name === 'NotAllowedError') return 'We need your camera for this. Allow it in your browser settings, then try again.';
    if (err.name === 'NotFoundError') return 'No camera found. Open dateordie.org on your phone and log in with the same email.';
    if (err.name === 'NotReadableError') return 'Another app is using your camera. Close it, then try again.';
    if (camera) { console.warn(err); return 'The face check didn’t load. Check your connection, then try again. Still stuck? Try another phone or browser.'; }
    return 'The camera won’t open here. If you came from Instagram or another app, open dateordie.org in Safari or Chrome.';
  };
  const snap = (video) => {
    if (!video.videoWidth) throw new Error('camera not ready');
    const scale = Math.min(1, 1000 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = h('canvas', { width: Math.round(video.videoWidth * scale), height: Math.round(video.videoHeight * scale) });
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('no image'))), 'image/jpeg', 0.85));
  };

  const open = new Set(['', 'login', 'join', 'reset', 'code', 'deleted']);
  const render = () => {
    const [name, arg] = location.hash.slice(1).split('-');
    const known = Object.hasOwn(screens, name) ? name : '';
    if (!me && !open.has(known)) return redirect('/login');
    if (me && ['login', 'join', 'reset'].includes(known)) return redirect(nextStep());
    stopCamera();
    const view = screens[known](arg);
    if (!view) return;
    main.replaceChildren(view);
    window.scrollTo(0, 0);
    const heading = main.querySelector('h1');
    if (known && heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  };

  (async () => {
    // An emailed link lands here with tokens or an error in the hash; loadMe lets Supabase read it first.
    const fromEmail = /access_token|error_description/.test(location.hash);
    const expired = /error_description/.test(location.hash);
    try { me = await api.loadMe(); } catch (err) { console.error(err); }
    window.addEventListener('hashchange', render);
    if (fromEmail) history.replaceState(null, '', location.pathname + location.search + toHash(me ? '/password' : '/reset')); // the emailed link does what the code does
    render();
    if (expired && !me) main.querySelector('.error').textContent = 'That link has expired. Ask for a new one.';
  })();
})();
