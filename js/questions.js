// Wording is Bobby's to change freely: edit the text, keep the key in front of it.
// Keys are what the database stores (private.answer_options), so saved answers survive a rewrite.
// Only questions marked dealbreakers: true ask what to rule out in a partner (also enforced in private.strikes_valid).
window.DOD_QUESTIONS = [
  { id: 'recharging', topic: 'Recharging', text: 'How do you recharge after a long day?', options: {
    alone: 'Alone', one_or_two: 'With one or two close people', group: 'With a group', depends: 'Depends on the day' } },
  { id: 'pace', topic: 'Pace', text: 'How do you like to live?', options: {
    spontaneous: 'Spontaneously', planned: 'Mostly planned', mix: 'A mix' } },
  { id: 'values', topic: 'Values', text: 'Which matters most to you?', options: {
    honesty: 'Honesty', independence: 'Independence', ambition: 'Ambition', family: 'Family', adventure: 'Adventure' } },
  { id: 'conflict', topic: 'Conflict', text: 'After a disagreement, what do you usually do?', options: {
    right_then: "Work through it right then, while it's fresh",
    cool_off: 'Step away to cool off, then come back to it',
    big_ones_only: 'Let small things go and only raise the big ones',
    write_first: 'Write or think it through first, then bring it up' } },
  { id: 'fun', topic: 'Fun', text: 'What do you often do for fun?', options: {
    go_out: 'Go out with people', make_things: 'Make or build things', stay_in: 'Stay in and relax', explore: 'Explore new places' } },
  { id: 'care', topic: 'Care', text: 'How do you typically show affection?', options: {
    words: 'Words', time: 'Time together', touch: 'Physical affection', helping: 'Helping out', gifts: 'Gifts' } },
  { id: 'future', topic: 'Future', text: 'In five years, what do you want?', options: {
    settled: 'Settled with a partner', career: 'Building a career', moving: 'Traveling or moving', not_sure: 'Not sure yet' } },
  { id: 'home', topic: 'Home', text: 'How do you like your home?', options: {
    daily_tidy: 'Tidy at all times, a reset every day',
    weekly_tidy: 'Tidy once a week, lived-in between',
    own_way: 'Organized in my own way, even if it looks busy',
    relaxed: 'Relaxed, and I clean when it starts to bother me' } },
  { id: 'kids', topic: 'Kids', text: 'Do you want children?', options: {
    yes: 'Yes', open: 'Open to it', no: 'No',
    have_no_more: "Already have, and don't want more", have_open: 'Already have, and open to more' } },
  { id: 'smoking', topic: '', text: 'Smoking (cigarettes, vaping)', dealbreakers: true, options: {
    never: 'Never', occasionally: 'Occasionally', regularly: 'Regularly' } },
  { id: 'drugs', topic: '', text: 'Drugs (recreational, including weed)', dealbreakers: true, options: {
    never: 'Never', occasionally: 'Occasionally, socially', regularly: 'Regularly' } },
  { id: 'nightlife', topic: 'Alcohol and nightlife', text: 'How do you like your nights?', dealbreakers: true, options: {
    rarely: 'Rarely drink or go out', now_and_then: 'A drink or two, out now and then',
    often: 'Out often, drinking socially', most_weekends: 'Out most weekends, late nights' } },
  { id: 'intent', topic: 'Relationship intent', text: 'What are you looking for?', options: {
    long_term: 'Something long-term', open_long_term: 'Open to long-term if it feels right',
    see_where: 'Dating, see where it goes', monogamy_for_now: 'Monogamy for now, no long-term plan' } },
];
// Keys are also in the database (20270102140000_gender_options.sql).
window.DOD_GENDERS = {
  cis_woman: 'Cis woman', trans_woman: 'Trans woman', cis_man: 'Cis man', trans_man: 'Trans man',
  nb_afab: 'Non-binary, assigned female at birth', nb_amab: 'Non-binary, assigned male at birth',
};
