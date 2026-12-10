// Services people store logins for that Simple Icons does not include. Each gets a plain
// geometric mark or a monogram on its usual colour, never a copy of the real logo artwork.
const mark = (slug, title, hex, aliases, path) => ({ slug, title, hex, aliases, path })
const letters = (slug, title, hex, aliases, text) => ({ slug, title, hex, aliases, text })

export const EXTRA_BRANDS = [
  mark('microsoft', 'Microsoft', '0078D4', ['Microsoft account', 'Microsoft 365', 'Office', 'Live', 'live.com'], 'M2 2h9.5v9.5H2zM12.5 2H22v9.5h-9.5zM2 12.5h9.5V22H2zM12.5 12.5H22V22h-9.5z'),
  letters('microsoftoutlook', 'Outlook', '0A64AD', ['Hotmail', 'outlook.com', 'Outlook.com'], 'O'),
  letters('microsoftteams', 'Microsoft Teams', '5059C9', ['Teams'], 'T'),
  letters('xbox', 'Xbox', '107C10', ['Xbox Live', 'Xbox Game Pass'], 'X'),
  letters('skype', 'Skype', '00AFF0', [], 'S'),
  letters('linkedin', 'LinkedIn', '0A66C2', [], 'in'),
  letters('amazon', 'Amazon', 'FF9900', ['amazon.de', 'amazon.com', 'Amazon Prime'], 'a'),
  letters('primevideo', 'Prime Video', '1A98FF', ['Amazon Prime Video'], 'P'),
  letters('amazonwebservices', 'Amazon Web Services', '232F3E', ['AWS'], 'AWS'),
  letters('adobe', 'Adobe', 'EB1000', ['Adobe ID', 'Creative Cloud'], 'A'),
  letters('slack', 'Slack', '4A154B', [], 'S'),
  letters('yahoo', 'Yahoo', '6001D2', ['Yahoo Mail'], 'Y!'),
  letters('disneyplus', 'Disney+', '113CCF', ['Disney Plus', 'disneyplus'], 'D+'),
  letters('hulu', 'Hulu', '1CE783', [], 'h'),
  letters('ing', 'ING', 'FF6200', ['ING-DiBa', 'ING DiBa'], 'ING'),
  letters('dkb', 'DKB', '148DEA', ['Deutsche Kreditbank'], 'DKB'),
  letters('comdirect', 'comdirect', 'FFF500', [], 'c'),
  letters('volksbank', 'Volksbank', '0066B3', ['Raiffeisenbank', 'VR Bank', 'Volksbanken Raiffeisenbanken'], 'VR'),
  letters('lieferando', 'Lieferando', 'FF8000', ['Just Eat', 'Takeaway'], 'L'),
  letters('nintendo', 'Nintendo', 'E60012', ['Nintendo Account', 'Nintendo Switch Online'], 'N'),
  letters('battlenet', 'Battle.net', '148EFF', ['Blizzard', 'Battlenet'], 'B'),
  letters('openai', 'OpenAI', '0F0F0F', ['ChatGPT', 'chatgpt.com'], 'AI'),
  letters('canva', 'Canva', '00C4CC', [], 'C'),
  letters('tuta', 'Tuta', '850122', ['Tutanota', 'Tuta Mail'], 'T'),
  letters('telekom', 'Telekom', 'E20074', ['Deutsche Telekom', 'T-Online', 'MagentaTV'], 'T'),
  letters('booking', 'Booking.com', '003580', ['Booking'], 'B.'),
  letters('bolt', 'Bolt', '34D186', [], 'B'),
  letters('aol', 'AOL', '3D0A8F', ['AOL Mail'], 'Aol'),
]

// Old names that people still type for brands Simple Icons already has.
export const EXTRA_ALIASES = { x: ['Twitter', 'twitter.com'], meta: ['Facebook Login'], googlegemini: ['Bard'] }
