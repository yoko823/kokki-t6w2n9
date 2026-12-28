# 国旗アプリの声を VOICEVOX で作る（GitHub Actions 用）
#   python make_voice.py sample          聞き比べの見本
#   python make_voice.py full <声の名前> <話し方>   全部の言葉
import json, re, subprocess, sys, time, unicodedata, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
API = 'http://127.0.0.1:50021'
OUT = Path('out'); OUT.mkdir(exist_ok=True)

def call(path, data=None):
    r = urllib.request.Request(API + path, data=data, method='POST' if data is not None else 'GET', headers={'Content-Type': 'application/json'})
    return urllib.request.urlopen(r, timeout=120).read()

for _ in range(120):
    try: print('VOICEVOX', call('/version').decode()); break
    except Exception: time.sleep(1)
STYLE = {(s['name'], x['name']): x['id'] for s in json.loads(call('/speakers')) for x in s['styles']}

def query(text, sid):
    return json.loads(call(f'/audio_query?speaker={sid}&text=' + urllib.parse.quote(text), b''))

def make(name, text, sid, speed=1.0, inton=1.15):
    q = query(text, sid)
    q.update(speedScale=speed, intonationScale=inton, volumeScale=1.2, prePhonemeLength=.05, postPhonemeLength=.12, outputSamplingRate=24000, outputStereo=False)
    wav = call(f'/synthesis?speaker={sid}', json.dumps(q).encode())
    f = OUT / (name + '.mp3'); f.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', '-', '-ac', '1', '-b:a', '48k', str(f)], input=wav, check=True)

def norm(s):
    s = unicodedata.normalize('NFKC', s)
    s = ''.join(chr(ord(c) + 96) if 'ぁ' <= c <= 'ゖ' else c for c in s)
    return re.sub(r"[^ァ-ヴ]", '', s).translate(str.maketrans('ヂヅヲ', 'ジズオ'))

if sys.argv[1] == 'sample':
    TEXT = 'どこの国の、国旗かな？ 正解！フランス！ ざんねん。正解は、ブラジル。南アメリカの国だよ。もう一度、言ってみて！'
    for i, k in enumerate([('四国めたん', 'ノーマル'), ('九州そら', 'ノーマル'), ('ずんだもん', 'ノーマル'), ('春日部つむぎ', 'ノーマル')], 1):
        make(f'sample{i}', TEXT, STYLE[k]); print(i, *k)
else:
    sid = STYLE[(sys.argv[2], sys.argv[3])]
    R = {'asia': 'アジア', 'europe': 'ヨーロッパ', 'africa': 'アフリカ', 'north': '北アメリカ', 'south': '南アメリカ', 'oceania': 'オセアニア'}
    job, region = {}, None
    for line in Path('countries.js').read_text(encoding='utf8').splitlines():
        m = re.match(r'^(?:(\w+):`)?([a-z]{2})\|([^|]+)\|', line)
        if not m: continue
        region = m[1] or region
        name, _, yomi = m[3].partition('/'); yomi = yomi or name
        name, yomi = name.replace('・', ''), yomi.replace('・', '')
        kana = norm(query(name, sid)['kana'])          # 読みまちがいはふりがなで言わせる
        if kana != norm(yomi): print('読み', name, kana, '→', yomi); name = yomi
        c, r = m[2], R[region]
        job[f'{c}-n'] = name
        job[f'{c}-o'] = f'正解！{name}！'
        job[f'{c}-p'] = f'すごい！正解！{name}だよ！'
        job[f'{c}-x'] = f'ざんねん。正解は、{name}。{r}の国だよ。'
        job[f'{c}-q'] = f'{name}は、どこの地域かな？'
    for k, r in R.items():
        job[f'r-{k}'] = r; job[f'r-{k}-q'] = f'{r}の国は、どれかな？'
    job |= {'s-hello': 'どこの国の、国旗かな？赤いボタンを押して、言ってね！', 's-which': 'どこの国の、国旗かな？', 's-again': 'もう一度！どこの国かな？',
            's-retry': 'もう一度！', 's-pardon': 'うーん、もう一度、言ってみて！', 's-silent': '聞こえなかったよ。もう一度、言ってみて！',
            's-perfect': 'すごい！ぜんぶ正解！', 's-good': 'よく、がんばったね！'}
    with ThreadPoolExecutor(4) as ex: list(ex.map(lambda kv: make(*kv, sid), job.items()))
    print(len(job), '個')
