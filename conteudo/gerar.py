# Gera biblioteca.json a partir de livros.json, temas.json e resumos/*.html
import json, re, glob, os, datetime, sys
livros=json.load(open('livros.json')); temas=json.load(open('temas.json'))
L={l['id'] for l in livros}; T={t['id'] for t in temas}
NIVEIS=[{"n":1,"nome":"Fundamentos","desc":"Conceitos e classificações que sustentam o resto."},
        {"n":2,"nome":"Aplicação clínica","desc":"Técnicas, protocolos e passo a passo do atendimento."},
        {"n":3,"nome":"Aprofundamento","desc":"Casos especiais, complicações e detalhes de prova."}]
res=[]; erros=[]
for f in sorted(glob.glob('resumos/*.html')):
    rid=os.path.basename(f)[:-5]; s=open(f).read()
    m=re.match(r'<!--\n(.*?)\n-->\n',s,re.S)
    if not m: erros.append(f'{rid}: sem cabeçalho'); continue
    meta=json.loads(m.group(1)); html=s[m.end():].strip()
    if '<script' in html.lower(): erros.append(f'{rid}: contém script')
    if meta['tema'] not in T: erros.append(f'{rid}: tema {meta["tema"]}')
    for r in meta.get('refs',[]):
        if r['livro'] not in L: erros.append(f'{rid}: livro {r["livro"]}')
    meta.update(id=rid, html=html)
    res.append(meta)
if erros: print('\n'.join(erros)); sys.exit(1)
res.sort(key=lambda r:(r['tema'],r['nivel'],r['ordem']))
out={"fichas":json.load(open("fichas.json")),"glossario":json.load(open("glossario.json")),"versao":datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),"niveis":NIVEIS,"temas":temas,"livros":livros,"resumos":res}
json.dump(out,open('biblioteca.json','w'),ensure_ascii=False)
print(len(res),'resumos ·',sum(1 for r in res if r.get('verificado')),'conferidos no livro ·',os.path.getsize('biblioteca.json')//1024,'KB')
