# Atlas Odonto: notas para continuar o trabalho

## Estado (29/11/2026)
- Site no ar: https://odonto-6c669.web.app (Firebase, projeto `odonto-6c669`).
- `public/`: app (index.html, app.js, estudo.js, viewer3d.js, firebase-config.js).
- `conteudo/`: resumos em `resumos/*.html` (cabeçalho JSON + HTML), `livros.json`, `temas.json`, `fichas.json`, `glossario.json`; `gerar.py` monta `biblioteca.json`.
- `.github/workflows/publicar.yml`: a cada push em `main` gera a biblioteca, grava no Firestore (`conteudo/meta` + `conteudo/parte-N`) e publica site e regras. Usa o segredo `FIREBASE_SERVICE_ACCOUNT`.
- E-mail do admin e senha inicial ficam em `public/firebase-config.js` (não repetir em documentos).

## Conteúdo
- Ordem de prioridade: Periodontia → Endodontia → Cirurgia oral (sem bucomaxilofacial) → Dentística → Anestesia → Farmacologia.
- Conferidos no livro: Periodontia (Carranza 12ª ed., 6 resumos) e Anestesia (Andrade 3ª ed., 4 resumos).
- Livros-base (pasta do Drive 1gVMqj-thk49fuol0DuwIYtE2cr1sbBxO): Andrade, Malamed, Carranza, Lopes & Siqueira, Navarro Vila (escaneado: precisa OCR), José Carlos Pereira (escaneado: precisa OCR).
- Arquivos > 10 MB: baixar com https://drive.usercontent.google.com/download?id=ID&export=download&confirm=t
- Cada resumo conferido recebe: `refs` com cap./páginas e `tipo: fonte`, `verificado: true`, `flashcards`, `questoes`, `prova` e, quando couber, `procedimento`, `comparar`, `aviso`.
- Resumir com palavras próprias, citando a fonte; nunca publicar PDFs ou links para eles.

## Próximo passo
Endodontia a partir do Lopes & Siqueira (5ª ed., 2020): conferir os 8 resumos `en-*`, acrescentar flashcards/questões e procedimentos (abertura coronária, odontometria, condensação lateral).
