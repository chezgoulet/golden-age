// Localization pipeline. English ships; Spanish and French are stubbed with
// key fallback, and all UI strings can be externalized by adding locales.
export const LOCALES = {
  en: {
    'menu.new': 'New Career', 'menu.continue': 'Continue', 'menu.settings': 'Settings',
    'hud.fame': 'Fame', 'hud.gold': 'Gold', 'port.market': 'Market', 'port.tavern': 'Tavern',
  },
  es: {
    'menu.new': 'Nueva Carrera', 'menu.continue': 'Continuar', 'menu.settings': 'Ajustes',
    'hud.fame': 'Fama', 'hud.gold': 'Oro', 'port.market': 'Mercado', 'port.tavern': 'Taberna',
  },
  fr: {
    'menu.new': 'Nouvelle Carrière', 'menu.continue': 'Continuer', 'menu.settings': 'Réglages',
    'hud.fame': 'Renommée', 'hud.gold': 'Or', 'port.market': 'Marché', 'port.tavern': 'Taverne',
  },
};
let current = 'en';
export function setLanguage(lang) { current = LOCALES[lang] ? lang : 'en'; }
export function getLanguage() { return current; }
export function t(key, vars = {}) {
  const str = LOCALES[current]?.[key] ?? LOCALES.en[key] ?? key;
  return str.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);
}
export const LANGUAGES = [{ id: 'en', name: 'English' }, { id: 'es', name: 'Español' }, { id: 'fr', name: 'Français' }];
