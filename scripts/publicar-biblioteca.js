// Publica conteudo/biblioteca.json no Firestore (mesmo formato do Painel ADMIN: meta + partes).
const admin = require('firebase-admin');
const fs = require('fs');
admin.initializeApp({ credential: admin.credential.applicationDefault() });
const db = admin.firestore();
(async () => {
  const dados = JSON.parse(fs.readFileSync('conteudo/biblioteca.json', 'utf8'));
  if (dados.resumos.some(r => /<script/i.test(r.html || ''))) throw new Error('Conteúdo com <script> não é permitido.');
  const txt = JSON.stringify(dados), TAM = 700000, partes = [];
  for (let i = 0; i < txt.length; i += TAM) partes.push(txt.slice(i, i + TAM));
  const antes = await db.doc('conteudo/meta').get();
  const nAntes = antes.exists ? (antes.data().partes || 0) : 0;
  const b = db.batch();
  partes.forEach((p, i) => b.set(db.doc('conteudo/parte-' + i), { json: p }));
  for (let i = partes.length; i < nAntes; i++) b.delete(db.doc('conteudo/parte-' + i));
  b.set(db.doc('conteudo/meta'), { partes: partes.length, versao: dados.versao || '', total: dados.resumos.length, atualizadoEm: admin.firestore.FieldValue.serverTimestamp() });
  await b.commit();
  console.log(`Biblioteca publicada: ${dados.resumos.length} resumos em ${partes.length} parte(s).`);
})().catch(e => { console.error(e); process.exit(1); });
