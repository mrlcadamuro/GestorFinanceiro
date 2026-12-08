// O mesmo núcleo de contas do app (public/core.js), carregado no servidor.
import '../../public/core.js';
export const C = globalThis.RumoCore;
export const todayBR = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 10);
