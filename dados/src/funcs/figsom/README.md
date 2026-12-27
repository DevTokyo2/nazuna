# figsom: figurinha com som para bots de WhatsApp (Baileys)

Comando pronto para o seu bot criar **figurinhas com som**, a novidade do WhatsApp de novembro de 2026.
A pessoa manda uma imagem, um vídeo ou responde uma figurinha, e o bot pede o áudio.

Feito para o **Opala**, o bot de WhatsApp do [Project Gems](https://projectgems.com.br/opala/).
Código do Opala: https://codeberg.org/ruan2311/opala

## Como funciona para quem usa o bot
1. Manda uma foto ou um vídeo (até 9,9 s) com a legenda `!figsom`, ou responde uma foto, um vídeo ou **uma figurinha que já existe** com `!figsom`.
   Também pode mandar só `!figsom` e depois a mídia.
2. O bot pede o áudio: gravado na hora ou um arquivo, até **10 segundos** (se passar, usa só o começo).
   Se for vídeo, a pessoa pode mandar **mesmo** para usar o som do próprio vídeo.
3. O bot reage com ⏳ e manda a figurinha com som. **cancelar** desiste; o bot espera até 2 minutos.

## O que precisa
- Node.js 18 ou mais novo e o **Baileys 7** (testado no `baileys@7.0.0-rc13`).
- **ffmpeg e ffprobe com libopus** (o formato de áudio do WhatsApp). Confira com `ffmpeg -encoders | grep libopus`.
  Se o ffmpeg não estiver no PATH, use as variáveis `FFMPEG_PATH` e `FFPROBE_PATH`.
- Pacotes: `npm install fluent-ffmpeg node-webpmux` (o `node-webpmux` é opcional: só põe o nome do pacote e o autor na figurinha).

## Como colocar no seu bot
Copie `figurinhaSom.js` e `exemplo.js` para a pasta do bot (o projeto precisa usar `import`, isto é, `"type": "module"`).

```js
import { figsom } from './exemplo.js';

sock.ev.on('messages.upsert', async ({ messages }) => {
  for (const msg of messages) {
    if (await figsom(sock, msg)) continue; // a mensagem era do figsom
    // ... o resto do seu bot
  }
});
```

No `exemplo.js` você muda o prefixo (`PREFIXO`), os nomes do comando (`COMANDOS`) e os textos.
Se o seu bot já tem o próprio jeito de ler comandos, use só a função do `figurinhaSom.js`:

```js
import { enviarFigurinhaSom } from './figurinhaSom.js';

await enviarFigurinhaSom(sock, jid, {
  midia: bufferDaImagem,   // imagem, vídeo ou figurinha WebP pronta
  tipo: 'image',           // 'image', 'video' ou 'sticker'
  audio: bufferDoAudio,    // qualquer áudio que o ffmpeg leia (vídeo com som também serve)
  pacote: 'Meu bot',
  autor: 'Fulano'
}, { quoted: msg });
```

## Por dentro (para quem quiser entender)
A figurinha com som é uma figurinha comum com um áudio dentro. O Baileys ainda não conhece esse tipo
de mensagem, então o `figurinhaSom.js` monta esse pedaço no formato do WhatsApp:

```
Message.audioStickerMessage (campo 134)
  └ FutureProofMessage.message (campo 1)
      └ Message.stickerMessage (campo 26)
          └ StickerMessage.audioMessage (campo 26)  ← o áudio em ogg opus
```

Ele envolve o `proto.Message.encode` do Baileys: só as mensagens do figsom ganham o campo 134;
as outras mensagens do bot continuam iguais. Quando o Baileys passar a conhecer esse tipo, dá para
trocar isso pelo envio normal.

## Avisos
- Em novembro de 2026 a figurinha com som ainda estava em **teste** no WhatsApp (beta do Android).
  Quem ainda não recebeu a novidade pode ver a figurinha sem som, ou nem ver.
- Use sempre um número secundário no bot, nunca o principal (risco de banimento).

Licença ISC (veja `LICENSE`). Feito por Ruan Amaral, Project Gems, 2026.

---

## Resumen en español
**figsom** es un comando listo para que tu bot de WhatsApp (Baileys) cree **stickers con sonido**.
La persona envía una imagen, un video (hasta 9,9 s) o responde un sticker con `!figsom`, y el bot pide
el audio (hasta 10 segundos; si es más largo, usa solo el comienzo). Con video, **mesmo** usa el sonido
del propio video; **cancelar** cancela. Requiere Node.js 18+, Baileys 7 (probado en `7.0.0-rc13`) y
ffmpeg con libopus (`npm install fluent-ffmpeg node-webpmux`). Copia `figurinhaSom.js` y `exemplo.js`
a tu bot y llama a `figsom(sock, msg)` en `messages.upsert`. En noviembre de 2026 la función aún estaba
en prueba (beta de Android). Licencia ISC.
