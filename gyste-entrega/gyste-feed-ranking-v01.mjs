// gyste-feed-ranking-v01.mjs — Puntuación por intereses para el feed «Para ti»
// Autoría: Muse (2026-12-08). Módulo aparte, sin tocar index.html.
// Lo mejor de TikTok (descubrimiento por intereses) y de Facebook
// (guardar y compartir pesan más que un like) aplicado a GYSTE.
//
// Uso (lo cablea ChatGPT en index.html, ver INSTRUCCIONES_CHATGPT.md):
//   import { rankFeed } from "./gyste-feed-ranking-v01.mjs";
//   const ordenadas = rankFeed(posts, me);
//   posts: [{id, authorId, createdAt, views, completions, shares, saves,
//            reactions, reactionTypes, comments}]
//   me: {id, following: [userId, ...]}
// Devuelve la misma lista ordenada de mayor a menor puntuación.
// Es una función pura: no lee ni escribe nada, así se puede probar sola.

// Pesos transparentes (se pueden ajustar sin tocar la lógica).
export const GYSTE_FEED_WEIGHTS = {
  followedAuthor: 20,   // el autor es seguido por el usuario (impulso, no veto)
  completion: 40,       // ver el vídeo/foto entero (0..1) — lo que más pesa (TikTok)
  share: 15,            // cada compartido (con tope)
  save: 12,             // cada guardado (con tope) — Facebook: vale 10x un like
  reaction: 5,          // cada reacción
  reactionDiversity: 8, // cada tipo distinto de reacción además del primero
  comment: 10,          // cada comentario (con tope)
  maxShares: 5,         // tope de compartidos que cuentan
  maxSaves: 5,          // tope de guardados que cuentan
  maxComments: 10,      // tope de comentarios que cuentan
  halfLifeHours: 72,    // la puntuación se reduce a la mitad cada 72 h
};

export function scorePost(post, me, weights = GYSTE_FEED_WEIGHTS) {
  const p = post || {};
  const w = weights;
  let score = 0;
  if (me && Array.isArray(me.following) && me.following.includes(p.authorId)) {
    score += w.followedAuthor;
  }
  const completion = Math.min(1, Math.max(0, Number(p.completions || 0) / Math.max(1, Number(p.views || 1))));
  score += w.completion * completion;
  score += w.share * Math.min(w.maxShares, Number(p.shares || 0));
  score += w.save * Math.min(w.maxSaves, Number(p.saves || 0));
  score += w.reaction * Number(p.reactions || 0);
  const types = Math.max(0, Number(p.reactionTypes || 0) - 1);
  score += w.reactionDiversity * types;
  score += w.comment * Math.min(w.maxComments, Number(p.comments || 0));
  // Recencia: decaimiento exponencial por edad (en horas).
  const created = p.createdAt ? new Date(p.createdAt).getTime() : Date.now();
  const ageHours = Math.max(0, (Date.now() - created) / 3600000);
  score *= Math.pow(0.5, ageHours / w.halfLifeHours);
  return Math.round(score * 100) / 100;
}

// Ordena el feed «Para ti». Un gran contenido de alguien que NO sigues
// puede superar a un contenido flojo de alguien que sí sigues: eso es
// el descubrimiento por intereses (TikTok), no solo el círculo de amigos.
export function rankFeed(posts, me, weights = GYSTE_FEED_WEIGHTS) {
  return [...(posts || [])]
    .map((p) => ({ post: p, score: scorePost(p, me, weights) }))
    .sort((a, b) => b.score - a.score || String(a.post.id).localeCompare(String(b.post.id)))
    .map((x) => x.post);
}
