const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error('Production requires a JWT_SECRET of at least 32 characters.');
}

const databaseFile = path.resolve(__dirname, '..', process.env.DATABASE_FILE || './data/seollem.json');

module.exports = {
  host: process.env.HOST || '127.0.0.1',
  port: parseInt(process.env.PORT, 10) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'seollem_default_dev_secret_key_change_in_prod',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '*')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean),

  // LLM Config
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
  // Safety checks, memory recording, speaker framing and draft review are
  // analysis calls; they can run on a cheaper model than the reply writer.
  geminiAnalysisModel: process.env.GEMINI_ANALYSIS_MODEL || process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  defaultLlmProvider: process.env.DEFAULT_LLM_PROVIDER || 'gemini',
  safetyClassifier: process.env.SAFETY_CLASSIFIER === 'jev_hybrid' ? 'jev_hybrid' : 'gemini',
  typesafeApiKey: process.env.TYPESAFE_API_KEY || '',
  veniceApiKey: process.env.VENICE_API_KEY || '',
  // gemini: Gemini writes every turn. venice: Venice writes every turn.
  // hybrid: Gemini writes by default; verified adults' explicit turns (and
  // their Gemini-blocked turns) go to Venice so explicit text stays off Gemini.
  chatWriter: ['venice', 'hybrid'].includes(process.env.CHAT_WRITER) ? process.env.CHAT_WRITER : 'gemini',
  veniceModel: process.env.VENICE_MODEL || 'deepseek-v4-1-flash-1017-uncensored',

  gaPropertyId: /^\d{5,20}$/.test(process.env.GA_PROPERTY_ID || '') ? process.env.GA_PROPERTY_ID : '',
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '',
  adminEntryPath: process.env.ADMIN_ENTRY_PATH || '/ops-manage-2026/admin',
  gaMeasurementId: /^G-[A-Z0-9]{6,20}$/.test(process.env.GA_MEASUREMENT_ID || '') ? process.env.GA_MEASUREMENT_ID : '',

  // Economy rules
  heartsPerMessage: parseFloat(process.env.HEARTS_PER_MESSAGE) || 3.7,
  defaultGuestHearts: parseFloat(process.env.DEFAULT_GUEST_HEARTS) || 50,
  phoneAuthBonusHearts: parseFloat(process.env.PHONE_AUTH_BONUS_HEARTS) || 100,
  dailyFreeHearts: Number.isFinite(parseFloat(process.env.DAILY_FREE_HEARTS)) ? parseFloat(process.env.DAILY_FREE_HEARTS) : 10,

  // Database
  databaseFile,
  sqliteFile: process.env.SQLITE_FILE || databaseFile.replace(/\.json$/, '') + '.sqlite',
  aligoApiKey: process.env.ALIGO_API_KEY || '',
  aligoUserId: process.env.ALIGO_USER_ID || '',
  aligoSender: process.env.ALIGO_SENDER || '',
  aligoTestMode: process.env.ALIGO_TESTMODE_YN === 'Y'
};
