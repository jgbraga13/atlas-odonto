# Converte o atlas-conteudo.html antigo em resumos individuais com metadados.
import re, json, os
src=open('atlas-conteudo.html').read()
TEMA={'dt':'dentistica','pe':'periodontia','ci':'cirurgia','en':'endodontia','fa':'farmacologia'}
BASE={'dentistica':'pereira-dentistica','periodontia':'carranza-12','cirurgia':'navarro-cirugia','endodontia':'lopes-siqueira-2020','farmacologia':'andrade-2014'}
M={ # id: (nivel, ordem, assuntos, extras_refs, modelo3d)
 'dt-black':(1,1,['cárie','classificação de Black','diagnóstico'],[],None),
 'dt-preparo':(1,2,['preparo cavitário','mínima intervenção'],[],None),
 'dt-adesao':(1,3,['adesão','sistemas adesivos','camada híbrida'],[],None),
 'dt-isolamento':(2,1,['isolamento absoluto','biossegurança'],[],None),
 'dt-protecao':(2,2,['complexo dentino-pulpar','proteção pulpar'],[],None),
 'dt-resina':(2,3,['resina composta','técnica incremental','fator C'],[],None),
 'dt-classe2':(2,4,['resina composta','matriz e cunha','ponto de contato'],[],None),
 'dt-amalgama':(2,5,['amálgama','preparo cavitário'],[],None),
 'dt-clareamento':(3,1,['clareamento dental','sensibilidade dentinária'],[],None),
 'pe-anatomia':(1,1,['periodonto','espaço biológico','anatomia dental'],[],'molar'),
 'pe-classificacao':(1,2,['classificação 2017','periodontite','gengivite'],['aap-efp-2017'],None),
 'pe-exame':(2,1,['sondagem periodontal','nível de inserção clínica','diagnóstico'],[],None),
 'pe-higiene':(2,2,['escovação','controle de biofilme','clorexidina'],[],None),
 'pe-rar':(2,3,['raspagem e alisamento radicular','curetas Gracey'],[],None),
 'pe-cirurgia':(3,1,['cirurgia periodontal','recessão gengival','espaço biológico','urgências'],[],None),
 'ci-pre':(1,1,['avaliação pré-operatória','biossegurança','ASA'],[],None),
 'ci-anestesia':(1,2,['anestesia local','técnicas anestésicas','BNAI'],['malamed-2013'],None),
 'ci-exodontia':(2,1,['exodontia','fórceps e alavancas'],[],None),
 'ci-retalho':(2,2,['retalhos','osteotomia','exodontia'],[],None),
 'ci-sutura':(2,3,['sutura','fios cirúrgicos'],[],None),
 'ci-terceiros':(3,1,['terceiros molares','classificação de Winter','Pell e Gregory'],[],None),
 'ci-complicacoes':(3,2,['complicações cirúrgicas','alveolite','comunicação bucossinusal','hemorragia'],[],None),
 'en-diagnostico':(1,1,['diagnóstico pulpar','pulpite','periodontite apical'],[],None),
 'en-anatomia':(1,2,['anatomia interna','canais radiculares','anatomia dental'],[],'molar,incisivo'),
 'en-abertura':(2,1,['abertura coronária','anatomia interna'],[],'molar'),
 'en-odontometria':(2,2,['odontometria','comprimento de trabalho'],[],None),
 'en-preparo':(2,3,['preparo químico-mecânico','instrumentação'],[],None),
 'en-irrigacao':(2,4,['irrigação','hipoclorito de sódio','medicação intracanal'],[],None),
 'en-obturacao':(2,5,['obturação','guta-percha'],[],None),
 'en-urgencias':(3,1,['urgências','abscesso','acidentes endodônticos'],[],None),
 'fa-analgesicos':(2,3,['analgesia','AINEs','corticosteroides','dor'],[],None),
 'fa-antibioticos':(2,4,['antibióticos','profilaxia antibiótica','endocardite'],['aha-2021'],None),
 'fa-ansioliticos':(2,5,['sedação mínima','benzodiazepínicos'],[],None),
 'fa-especiais':(3,1,['gestantes','hipertensão','diabetes','anticoagulantes','pacientes especiais'],[],None),
 'fa-prescricao':(3,2,['prescrição','interações medicamentosas'],[],None),
}
SKIP={'fa-anestesicos'}   # substituído por resumos novos escritos a partir do Andrade
arts=re.findall(r'<article class="topic" id="([^"]+)">(.*?)\n      </article>',src,re.S)
n=0
for tid,body in arts:
    if tid in SKIP: continue
    tag=re.search(r'<span class="tag">(.*?)</span>',body).group(1)
    tit=re.search(r'<h3>(.*?)</h3>',body).group(1)
    i=body.index('<div class="t-body">')+len('<div class="t-body">')
    html=body[i:body.rindex('</div>')].strip()
    tema=TEMA[tid[:2]]; nv,od,ass,extra,m3=M[tid]
    refs=[{"livro":BASE[tema],"tipo":"consulta"}]+[{"livro":x,"tipo":"consulta"} for x in extra]
    meta={"titulo":tit,"tema":tema,"tipo":tag,"nivel":nv,"ordem":od,"assuntos":ass,"refs":refs,"verificado":False}
    if m3: meta["modelo3d"]=m3.split(',')
    open(f'resumos/{tid}.html','w').write('<!--\n'+json.dumps(meta,ensure_ascii=False,indent=1)+'\n-->\n'+html+'\n')
    n+=1
print(n,'resumos migrados')
