# Random whole nights through the real database functions, checked by an independent re-count of the rules.
# Usage: many_nights.py <socket dir> <database with all migrations and an org@x organiser> random|women65|small|picky|eager|queer <first seed> <last seed>. Yes chances are guesses.
import sys, json, random, math, subprocess, psycopg2, collections
TOTAL_ONLY = False  # True compares with one cap for both hunts (needs private.early_bell changed too)
host, db, scen, s0, s1 = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
S = dict(random=dict(n=133, women=.5, queer=.15, yes=.42), women65=dict(n=133, women=.65, queer=.15, yes=.42), small=dict(n=64, women=.5, queer=.15, yes=.42),
         picky=dict(n=133, women=.5, queer=.15, yes=.25), eager=dict(n=133, women=.5, queer=.15, yes=.6), queer=dict(n=133, women=.5, queer=.5, yes=.42))[scen]
c = psycopg2.connect(host=host, dbname=db, user='postgres'); cur = c.cursor()
def q(sql, *a): cur.execute(sql, a); return cur.fetchall() if cur.description else None
OPT = q('select private.answer_options()')[0][0]
def login(u): q("select set_config('request.jwt.claim.sub', %s, true)", u)
def call(u, sql, *a): login(u); return q(sql, *a)[0][0]
def legal(a, b, la, lb):  # the rules, written again from Bobby's decisions
    for x, y, l in ((a, b, la), (b, a, lb)):
        if y['g'] not in x['open']: return 'gender'
        if min(x['age'], y['age']) < 22 < max(x['age'], y['age']): return 'under22'
        w = 3 if l >= 1 else 0
        if not x['lo'] - w <= y['age'] <= x['hi'] + w: return 'age'
        if l < 2 and any(y['ans'][k] in v for k, v in x['strikes'].items()): return 'strike'
    if {a['ans']['intent'], b['ans']['intent']} == {'long_term', 'monogamy_for_now'}: return 'intent'
    if {a['ans']['kids'], b['ans']['kids']} == {'yes', 'no'} and max(la, lb) < 3: return 'kids'
def night(seed):
    R = random.Random(f'{scen}{seed}'); N = S['n']
    org = q("select id from auth.users where email='org@x'")[0][0]
    q("update public.nights set is_open=false"); q("insert into public.nights(name,is_open) values ('sim',true)"); nid = q("select private.current_night()")[0][0]
    P = {}
    for i in range(N):
        u = q("insert into auth.users(email) values (%s) returning id::text", f's{i}@x')[0][0]
        W, M, NB = ['cis_woman', 'trans_woman'], ['cis_man', 'trans_man'], ['nb_afab', 'nb_amab']
        g = R.choice(NB) if R.random() < .04 else (W if R.random() < S['women'] else M)[R.random() < .04]
        if R.random() < S['queer'] or g in NB: op = R.choice([[g], W + M + NB, W + M + NB])
        else: op = M if g in W else W
        age = R.randint(18, 45); lo = max(18, age - R.randint(1, 12)); hi = age + R.randint(1, 12)
        if age > 22: lo = max(22, lo)   # the form does the same
        if age < 22: hi = min(22, hi)
        ans = {k: R.choice(v) for k, v in OPT.items()}
        st = {k: R.sample([o for o in OPT[k] if o != ans[k]], R.randint(1, len(OPT[k]) - 2)) for k in ('smoking', 'drugs', 'nightlife') if R.random() < .4}
        P[u] = dict(g=g, open=op, age=age, lo=lo, hi=hi, ans=ans, strikes=st, base=R.gauss(0, .9), looks=R.gauss(0, .9), flaky=R.random() < .05)
        q("insert into public.profiles(user_id,first_name,age,gender,open_to,age_min,age_max,answers,strikes,terms_accepted_at,matching_consent_at) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,now(),now())",
          u, f'S{i}', age, g, op, lo, hi, json.dumps(ans), json.dumps(st))
        q("insert into public.tickets(night_id,user_id) values (%s,%s)", nid, u)
    login(org); fits = {a: b for a, b, _ in q("select user_id::text, fits, fits_paid from public.organiser_fits()")}
    bad = []
    chk = {u: sum(1 for v in P if v != u and not legal(P[u], P[v], 0, 0)) for u in P}
    if chk != fits: bad.append('fits count')
    T = {u: t for u, t in q("select user_id::text, id::text from public.tickets where night_id=%s", nid)}
    came = [u for u in P if fits[u] >= 3]; blocked = N - len(came); [q("select public.organiser_set_paid(%s,true)", T[u]) for u in came]
    came = [u for u in came if R.random() > .06]; R.shuffle(came); num = {u: call(org, "select public.door_check_in(%s,true)", T[u]) for u in came}
    if sorted(num.values()) != list(range(1, len(came) + 1)): bad.append('numbers')
    who = {n: u for u, n in num.items()}; login(org)
    q("select public.game_next('hunt','wait')"); q("select public.game_next('hunt','intro')")
    lv = dict(q("select user_id::text, level from private.players where night_id=%s", nid))
    L = {u: [who[x['number']] for x in call(u, "select public.my_night()")['list']] for u in came}
    for u in came:
        want = {v for v in came if v != u and not legal(P[u], P[v], lv[u], lv[v])}
        if set(L[u]) != want: bad.append('list')
    res = dict(people=len(came), blocked=blocked, lists=sorted(len(x) for x in L.values()), widened=sum(v > 0 for v in lv.values()))
    taken = {}; fate = {}
    def yes(a, b):
        off = math.log(S['yes'] / (1 - S['yes'])) * 1.25
        return R.random() < 1 / (1 + math.exp(-(off + P[a]['base'] + P[b]['looks'])))
    for h, mins in ((1, 30), (2, 20)):
        live = [u for u in came if u not in taken]; half = max(1, len(came) * 30 // 200 if h == 1 and not TOTAL_ONLY else len(came) * 40 // 200 - len(taken) // 2); free = {u: R.uniform(0, 2) for u in live}
        if h == 2:
            lv = dict(q("select user_id::text, level from private.players where night_id=%s", nid))
            for u in live:
                L[u] = [who[x['number']] for x in call(u, "select public.my_night()")['list'] if not x['taken']]
                if set(L[u]) != {v for v in live if v != u and not legal(P[u], P[v], lv[u], lv[v])}: bad.append('list2')
            res['widened2'] = sum(lv[u] > 0 for u in live); res['list2'] = sorted(len(L[u]) for u in live)
        met = set() if h == 1 else met; back = set()
        say = {k: v for k, v in say.items() if v == 'maybe'} if h == 2 else {}; paired = {}; rang = None; t = 0; talks = collections.Counter(); seq = 0
        def stage(): return q("select stage from private.clock where night_id=%s and track='hunt'", nid)[0][0]
        pend = []
        while t < mins and not rang:
            for e in sorted(x for x in pend if x[0] <= t):
                pend.remove(e); _, a, b = e
                for x, y in R.sample([(a, b), (b, a)], 2):
                    if rang or x in paired or y in paired or P[x]['flaky'] and R.random() < .5: continue
                    again = say.get((x, y)) == 'maybe'
                    w = ('yes' if R.random() < .5 else 'maybe') if again else 'yes' if yes(x, y) else 'maybe' if R.random() < .35 else 'no'
                    call(x, "select public.my_tap(%s,%s)", num[y], w); say[x, y] = w
                    if w == 'yes' and say.get((y, x)) == 'yes': paired[x] = y; paired[y] = x; free[x] = free[y] = 99   # both hear it at once
                    elif w == 'yes' and R.random() < .03: call(x, "select public.my_tap(%s,%s)", num[y], 'no'); say[x, y] = 'no'   # changes their mind
                    if (stage() in ('result', 'over')) != (len(paired) // 2 >= half): bad.append('bell')
                    if stage() in ('result', 'over'): rang = t
            if rang: break
            for u in R.sample(live, 3):   # what three phones show right now
                v = call(u, "select public.my_night()")
                if u in paired: ok = v['state'] == 'paired' and who[v['partner']] == paired[u]
                else: ok = v['state'] == 'hunt' and {who[g['number']]: g['tap'] for g in v['list'] if who[g['number']] in live} == {x: say.get((u, x)) for x in L[u]} and all(g['taken'] == (who[g['number']] in paired or who[g['number']] in taken) for g in v['list'])
                if not ok: bad.append('phone')
            idle = [u for u in live if free[u] <= t]; R.shuffle(idle); busy = set()
            for u in idle:
                if u in busy: continue
                opts = [v for v in L[u] if v in free and free[v] <= t and v not in busy and frozenset((u, v)) not in met]
                if R.random() < .5: continue           # can't find anyone this minute
                if not opts: opts = [v for v in L[u] if say.get((u, v)) == 'maybe' and free.get(v, 99) <= t and v not in busy and (u, v) not in back]; back |= {(u, v) for v in opts[:1]}   # back to a maybe
                if not opts: continue
                v = opts[min(int(R.expovariate(.5)), len(opts) - 1)]   # mostly from the top of the list
                met.add(frozenset((u, v))); busy |= {u, v}; d = R.uniform(3, 7); free[u] = free[v] = t + d + 1; pend.append((t + d, u, v)); talks[u] += 1; talks[v] += 1
            t += 1
        if not rang: q("update private.clock set ends_at=now() where night_id=%s and track='hunt'", nid); q("select private.tick(%s)", nid)
        mine = paired
        got = {}
        for a, b in q("select a::text,b::text from private.couples where night_id=%s and hunt=%s", nid, h): got[a] = b; got[b] = a
        if got != mine: bad.append('couples')
        taken.update(got); res[f'couples{h}'] = len(got) // 2; res[f'rang{h}'] = rang; res[f'half{h}'] = half; res[f'talks{h}'] = sum(talks.values()) / max(1, len(live)); res[f'none{h}'] = sum(talks[u] == 0 for u in live)
        if h == 1: q("update private.clock set ends_at=now() where night_id=%s and track='hunt'", nid); q("select private.tick(%s)", nid)
    if len(came) >= 15 and len(taken) > .4 * len(came): bad.append('over 40%')
    # dates: everyone answers alone, some don't answer
    alive = {1: None, 2: None}
    for h in (1, 2):
        trk = f'couples{h}'; cp = {u: v for u, v in taken.items() if q("select hunt from private.couples where night_id=%s and %s::uuid in (a,b)", nid, u)[0][0] == h} if taken else {}
        for rnd, (p, steps) in enumerate(((.75, 2), (.7, 1)), 1):
            if not cp: break
            for _ in range(steps): q("update private.clock set ends_at=now() where night_id=%s and track=%s", nid, trk); q("select private.tick(%s)", nid)
            a = {u: (None if R.random() < .03 else R.random() < p) for u in cp}
            for u, d in a.items():
                if d is not None: call(u, "select public.my_answer(%s)", d)
            q("update private.clock set ends_at=now() where night_id=%s and track=%s", nid, trk); q("select private.tick(%s)", nid)
            for u in cp:
                s = call(u, "select public.my_night()")['state']; w = 'hold' if a[u] else 'no_answer' if a[u] is None else 'said_no'
                if s != w: bad.append(f'page {s} not {w}')
            q("update private.clock set ends_at=now() where night_id=%s and track=%s", nid, trk); q("select private.tick(%s)", nid)
            nxt = {u: v for u, v in cp.items() if a[u] and a[v]}
            for u in cp:
                s = call(u, "select public.my_night()")['state']; w = ('date' if rnd == 1 else 'survived') if u in nxt else 'dead' if a[u] else None
                if w and s != w: bad.append(f'page {s} not {w}')
            cp = nxt; res[f'pass{h}{rnd}'] = len(nxt) // 2
    for u in came:
        s = call(u, "select public.my_night()")
        if s['state'] not in ('dead', 'survived', 'said_no', 'no_answer') or (u not in taken and s['state'] != 'dead'): bad.append('end ' + s['state'])
    tot = q("select counts from private.totals where night_id=%s", nid)
    exp = dict(players=len(came), couples1=res['couples1'], couples2=res['couples2'], past1=res.get('pass11', 0) + res.get('pass21', 0), survived=res.get('pass12', 0) + res.get('pass22', 0))
    if not tot or tot[0][0] != exp: bad.append(f'totals {tot} {exp}')
    res['survived'] = exp['survived']; res['bad'] = bad; res['scen'] = scen; res['seed'] = seed; c.rollback(); return res
for s in range(s0, s1): print(json.dumps(night(s)), flush=True)
