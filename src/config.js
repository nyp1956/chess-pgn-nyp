/**
 * Konfiguration af backend-tjenester til chess-pgn-nyp.
 * 
 * Eksempel på brug i HTML:
 *   <script type="module">
 *     import { analyserConfig } from './src/config.js';
 *     console.log(analyserConfig.baseUrl);
 *   </script>
 */

export const analyserConfig = {
  /**
   * Base URL til chess-analyse-nyp backend.
   * Default: http://localhost:8090
   * 
   * Kan sættes via:
   *   - Miljøvariabel: VITE_ANALYSE_URL (Vite dev)
   *   - localStorage: analyserConfig.baseUrl efter app-start
   *   - Hard-coded i denne fil
   */
  baseUrl: (typeof import.meta.env === 'object' ? import.meta.env.VITE_ANALYSE_URL : undefined) ?? 'http://localhost:8090',

  /**
   * Timeout for analyse-kald i millisekunder.
   * Default: 60000 (1 minut)
   */
  timeoutMs: 60000,

  /**
   * Søgedybde for positionanalyse.
   * Default: 18 (matcher chess-analyse-nyp's default).
   * Brugeren kan ændre dette i viseren.
   */
  defaultDepth: 18,

  /**
   * MultiPV: antal bedste linjer at returnere.
   * Default: 3
   */
  defaultMultiPV: 3,

  /**
   * Sprogkode for kommentarer: 'en' (engelsk) eller 'da' (dansk).
   * Default: 'en'
   */
  defaultLanguage: 'en',
};

/**
 * Hent eller opdater backend-URL ved runtime (f.eks. fra en modal).
 * @param {string} url - Ny base URL
 */
export function setAnalyserBaseUrl(url) {
  if (!url || typeof url !== 'string') {
    throw new Error('analyserConfig baseUrl skal være en ikke-tom streng');
  }
  analyserConfig.baseUrl = url;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('analyserConfig.baseUrl', url);
  }
}

// Prøv at genhente gemt URL fra localStorage
if (typeof localStorage !== 'undefined') {
  const stored = localStorage.getItem('analyserConfig.baseUrl');
  if (stored) {
    analyserConfig.baseUrl = stored;
  }
}
