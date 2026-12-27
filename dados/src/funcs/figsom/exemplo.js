// Exemplo do comando !figsom: a pessoa manda a imagem, o vídeo ou responde uma figurinha,
// e o bot pede o áudio. Adapte o prefixo e os textos ao seu bot.
//
// Como ligar no seu bot:
//   import { figsom } from './exemplo.js';
//   sock.ev.on('messages.upsert', async ({ messages }) => {
//     for (const msg of messages) {
//       if (await figsom(sock, msg)) continue;  // a mensagem era do figsom
//       // ... o resto do seu bot
//     }
//   });
import { downloadContentFromMessage } from 'baileys';
import { enviarFigurinhaSom, LIMITE_SEGUNDOS } from './figurinhaSom.js';

const PREFIXO = '!';
const COMANDOS = ['figsom', 'stsom', 'figaudio'];
const TEMPO = 2 * 60 * 1000;          // quanto tempo o bot espera o áudio
const pendentes = new Map();          // "conversa|pessoa" → o que já foi mandado

async function baixar(conteudo, tipo) {
  const stream = await downloadContentFromMessage(conteudo, tipo);
  const partes = [];
  for await (const parte of stream) partes.push(parte);
  return Buffer.concat(partes);
}

// Imagem, vídeo ou figurinha da própria mensagem ou da mensagem respondida
function pegarMidia(m) {
  const q = m?.extendedTextMessage?.contextInfo?.quotedMessage;
  const fontes = [m, q, m?.viewOnceMessageV2?.message, q?.viewOnceMessageV2?.message];
  for (const f of fontes) if (f?.imageMessage) return { midia: f.imageMessage, tipo: 'image' };
  for (const f of fontes) if (f?.videoMessage) return { midia: f.videoMessage, tipo: 'video' };
  const fig = m?.stickerMessage || q?.stickerMessage;
  if (fig && !fig.isLottie) return { midia: fig, tipo: 'sticker' };
  return null;
}

function textoDe(m) {
  return (m?.conversation || m?.extendedTextMessage?.text || m?.imageMessage?.caption || m?.videoMessage?.caption || '').trim();
}

/** Devolve true quando a mensagem foi usada pelo figsom. */
export async function figsom(sock, msg) {
  if (!msg?.message || msg.key.fromMe) return false;
  const conversa = msg.key.remoteJid;
  const chave = `${conversa}|${msg.key.participant || conversa}`;
  const responder = (texto) => sock.sendMessage(conversa, { text: texto }, { quoted: msg });
  const reagir = (emoji) => sock.sendMessage(conversa, { react: { text: emoji, key: msg.key } }).catch(() => {});
  const texto = textoDe(msg.message);
  const comando = texto.startsWith(PREFIXO) && COMANDOS.includes(texto.slice(PREFIXO.length).split(/\s+/)[0].toLowerCase());

  const pedirAudio = async (pend) => {
    pendentes.set(chave, { ...pend, etapa: 'audio', expira: Date.now() + TEMPO });
    await responder(`🎙️ Agora me manda o *áudio* da figurinha\n\n• Gravado na hora ou um arquivo de áudio\n• Até *${LIMITE_SEGUNDOS} segundos* (se passar, uso só o começo)\n${pend.tipo === 'video' ? '• Quer o som do próprio vídeo? Manda *mesmo*\n' : ''}• Pra desistir, manda *cancelar*`);
  };

  // 1) O comando: com mídia, já pede o áudio; sem mídia, pede a mídia primeiro
  if (comando) {
    const achou = pegarMidia(msg.message);
    if (!achou) {
      pendentes.set(chave, { etapa: 'midia', expira: Date.now() + TEMPO });
      await responder(`📸 Me manda a *imagem*, o *vídeo* (até 9,9 s) ou uma *figurinha* pronta.\nPra desistir, manda *cancelar*.`);
    } else if (achou.tipo === 'video' && achou.midia.seconds > 9.9) {
      await responder(`O vídeo pode ter no máximo 9,9 segundos pra virar figurinha.`);
    } else {
      await pedirAudio(achou);
    }
    return true;
  }

  // 2) As respostas de quem está no meio do figsom
  const pend = pendentes.get(chave);
  if (!pend) return false;
  if (pend.expira < Date.now()) { pendentes.delete(chave); return false; }
  if (texto.toLowerCase() === 'cancelar') {
    pendentes.delete(chave);
    await responder('Tudo bem, cancelei a figurinha com som.');
    return true;
  }
  if (pend.etapa === 'midia') {
    const achou = pegarMidia(msg.message);
    if (!achou) return false;
    if (achou.tipo === 'video' && achou.midia.seconds > 9.9) {
      await responder('O vídeo pode ter no máximo 9,9 segundos. Manda outro ou *cancelar*.');
      return true;
    }
    await pedirAudio(achou);
    return true;
  }

  const doc = msg.message.documentMessage;
  const audioMsg = msg.message.audioMessage || (doc?.mimetype?.startsWith('audio/') ? doc : null);
  const somDoVideo = pend.tipo === 'video' && ['mesmo', 'video', 'vídeo'].includes(texto.toLowerCase());
  if (!audioMsg && !somDoVideo) return false;

  pendentes.delete(chave);
  await reagir('⏳');
  try {
    const midia = await baixar(pend.midia, pend.tipo === 'sticker' ? 'sticker' : pend.tipo);
    const audio = somDoVideo ? midia : await baixar(audioMsg, audioMsg === doc ? 'document' : 'audio');
    await enviarFigurinhaSom(sock, conversa, { midia, tipo: pend.tipo, audio, pacote: 'figsom', autor: msg.pushName || '' }, { quoted: msg });
    await reagir('✅');
    if (audioMsg?.seconds > LIMITE_SEGUNDOS) await responder(`O áudio passou de ${LIMITE_SEGUNDOS} segundos, então usei só o começo.`);
  } catch (e) {
    console.error('figsom:', e);
    await reagir('');
    await responder(e?.message === 'SEM_SOM' ? 'Não achei som nesse arquivo. Tenta de novo com outro áudio.' : 'Não consegui fazer a figurinha com som. Tenta de novo daqui a pouco.');
  }
  return true;
}
