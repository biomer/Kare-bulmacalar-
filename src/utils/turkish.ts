export const TURKISH_ALPHABET = 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ';

export function toTurkishUpperCase(input: string): string {
  return input.toLocaleUpperCase('tr-TR').trim();
}

export function stripForGrid(input: string): string {
  return toTurkishUpperCase(input).replace(/[^A-ZÇĞİÖŞÜ]/g, '');
}

export function getLetterCount(input: string): number {
  return stripForGrid(input).length;
}

export function formatTurkishDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const dateObj = new Date(year, month, day);
  return dateObj.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
  });
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeClueTerminology(text: string): string {
  if (!text) return text;
  let out = text;

  const L = '(?<![a-zçğıöşüA-ZÇĞİÖŞÜ])';
  const R = '(?![a-zçğıöşüA-ZÇĞİÖŞÜ])';

  // 1. tanrısal / Tanrısal -> İlâhî (must run before Tanrı/tanrı)
  out = out.replace(
    new RegExp(`${L}TANRISAL(LIK|LIĞI|LIĞA|LIKTA|LIKTAN)?${R}`, 'g'),
    (_, suf = '') => (suf ? `İLÂHÎ${suf}` : 'İLÂHÎ')
  );
  out = out.replace(
    new RegExp(`${L}[Tt]anrısal(lık|lığı|lığa|lıkta|lıktan|ca)?${R}`, 'g'),
    (_, suf = '') => {
      if (!suf) return 'İlâhî';
      const map: Record<string, string> = {
        lık: 'lik',
        lığı: 'liği',
        lığa: 'liğe',
        lıkta: 'likte',
        lıktan: 'likten',
        ca: 'ce',
      };
      return `İlâhî${map[suf] ?? suf}`;
    }
  );

  // 2. Capitalized Tanrı -> Allah (with Turkish consonant/vowel harmony)
  out = out.replace(new RegExp(`${L}Tanrı['’]?nın${R}`, 'g'), "Allah'ın");
  out = out.replace(new RegExp(`${L}Tanrı['’]?ya${R}`, 'g'), "Allah'a");
  out = out.replace(new RegExp(`${L}Tanrı['’]?yı${R}`, 'g'), "Allah'ı");
  out = out.replace(new RegExp(`${L}Tanrı['’]?da${R}`, 'g'), "Allah'ta");
  out = out.replace(new RegExp(`${L}Tanrı['’]?dan${R}`, 'g'), "Allah'tan");
  out = out.replace(new RegExp(`${L}Tanrı['’]?dır${R}`, 'g'), "Allah'tır");
  out = out.replace(new RegExp(`${L}Tanrı['’]?yla${R}`, 'g'), "Allah'la");
  out = out.replace(new RegExp(`${L}Tanrı['’]?la${R}`, 'g'), "Allah'la");
  out = out.replace(new RegExp(`${L}Tanrı['’]?sız${R}`, 'g'), "Allah'sız");
  out = out.replace(new RegExp(`${L}Tanrı['’]?sı${R}`, 'g'), "Allah'ı");
  out = out.replace(new RegExp(`${L}Tanrı${R}`, 'g'), 'Allah');
  out = out.replace(new RegExp(`${L}TANRI${R}`, 'g'), 'ALLAH');

  // 3. Lowercase tanrı -> ilâh (preserving Turkish morphology)
  out = out.replace(new RegExp(`${L}tanrısının${R}`, 'g'), 'ilâhının');
  out = out.replace(new RegExp(`${L}tanrısına${R}`, 'g'), 'ilâhına');
  out = out.replace(new RegExp(`${L}tanrısını${R}`, 'g'), 'ilâhını');
  out = out.replace(new RegExp(`${L}tanrısında${R}`, 'g'), 'ilâhında');
  out = out.replace(new RegExp(`${L}tanrısından${R}`, 'g'), 'ilâhından');
  out = out.replace(new RegExp(`${L}tanrısı${R}`, 'g'), 'ilâhı');
  out = out.replace(new RegExp(`${L}tanrının${R}`, 'g'), 'ilâhın');
  out = out.replace(new RegExp(`${L}tanrıya${R}`, 'g'), 'ilâha');
  out = out.replace(new RegExp(`${L}tanrıyı${R}`, 'g'), 'ilâhı');
  out = out.replace(new RegExp(`${L}tanrıda${R}`, 'g'), 'ilâhta');
  out = out.replace(new RegExp(`${L}tanrıdan${R}`, 'g'), 'ilâhtan');
  out = out.replace(new RegExp(`${L}tanrıdır${R}`, 'g'), 'ilâhtır');
  out = out.replace(new RegExp(`${L}tanrıyla${R}`, 'g'), 'ilâhla');
  out = out.replace(new RegExp(`${L}tanrılı${R}`, 'g'), 'ilâhlı');
  out = out.replace(new RegExp(`${L}tanrısız${R}`, 'g'), 'ilâhsız');
  out = out.replace(
    new RegExp(`${L}tanrılar([a-zçğıöşü]*)${R}`, 'g'),
    'ilâhlar$1'
  );
  out = out.replace(new RegExp(`${L}tanrı${R}`, 'g'), 'ilâh');

  return out;
}

