// Temas visuales seleccionables. Los colores viven en styles.css
// ([data-theme="…"]); aquí solo hay metadatos para el selector.
export const THEMES = [
  { id: 'clasico', label: 'Clásico', desc: 'Marino, crema y oro. La casa de siempre, puesta al día.', dark: false, meta: '#1C2B3A', sw: ['#1C2B3A', '#FAF7F2', '#B8975A'] },
  { id: 'speakeasy', label: 'Speakeasy', desc: 'Bar clandestino: verde casi negro, latón y tipografía art déco.', dark: true, meta: '#0D1411', sw: ['#0D1411', '#1B2621', '#C9A45C'] },
  { id: 'aperitivo', label: 'Aperitivo', desc: 'Terraza italiana a media tarde: rojo bitter, naranja y papel.', dark: false, meta: '#F7F0E6', sw: ['#F7F0E6', '#D2352B', '#F08A24'] },
  { id: 'neon', label: 'Neón', desc: 'Coctelería nocturna: violeta profundo con rosa y turquesa eléctricos.', dark: true, meta: '#0F0B1A', sw: ['#0F0B1A', '#FF4FA3', '#3EE6D2'] },
];

// Compatibilidad con las preferencias guardadas antes de los temas.
export const normalizeTheme = t => (t === 'dark' ? 'speakeasy' : t === 'light' || !THEMES.some(x => x.id === t) ? 'clasico' : t);
