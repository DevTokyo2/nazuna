// Canvas de play. Recebe a função principal do index.js
export default function criarPlay(gerarCanvas) {
  return {
    async vinil({ capa, query, autor, timestamp, seconds } = {}) {
      if (!query) {
        return { ok: false, msg: '❌ Informe o nome da música.' };
      }

      return gerarCanvas('vinil', { capa, query, autor, timestamp, seconds });
    },


     async vinil2({ capa, query, autor, timestamp, seconds, formato = 'vertical' } = {}) {
      if (!query) {
        return { ok: false, msg: '❌ Informe o nome da música.' };
      }
      return gerarCanvas('vinil', { capa, query, autor, timestamp, seconds, formato });
    },

     async basico({ capa, query, autor, timestamp, seconds } = {}) {
      if (!query) {
        return { ok: false, msg: '❌ Informe o nome da música.' };
      }

      return gerarCanvas('playbasico', { capa, query, autor, timestamp, seconds });
    }
  };
}