export interface VoiceAction {
  type:
    | 'SELECT_GRADE'
    | 'SELECT_SUBJECT'
    | 'SEARCH'
    | 'NAVIGATE'
    | 'SCROLL'
    | 'THEME'
    | 'CLICK_CMD'
    | 'STOP_VOICE'
    | 'UNKNOWN';
  grade?: number | 'all';
  subject?: string;
  query?: string;
  view?: 'library' | 'teacher' | 'admin' | 'accessibility';
  direction?: 'up' | 'down' | 'top';
  theme?: 'dark' | 'light';
  cmd?: string;
  feedback: string;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  first: 1,
  two: 2,
  second: 2,
  three: 3,
  third: 3,
  four: 4,
  fourth: 4,
  five: 5,
  fifth: 5,
  six: 6,
  sixth: 6,
  seven: 7,
  seventh: 7,
  eight: 8,
  eighth: 8,
  nine: 9,
  ninth: 9,
  ten: 10,
  tenth: 10,
  eleven: 11,
  eleventh: 11,
  twelve: 12,
  twelfth: 12,
};

const SUBJECT_KEYWORDS = [
  'mathematics',
  'math',
  'science',
  'physics',
  'chemistry',
  'biology',
  'english',
  'history',
  'geography',
  'computer science',
  'economics',
  'social studies',
  'languages',
];

export function parseVoiceTranscript(raw: string): VoiceAction {
  const text = raw.toLowerCase().trim();

  if (!text) {
    return { type: 'UNKNOWN', feedback: '' };
  }

  if (text.includes('stop listening') || text.includes('voice off')) {
    return { type: 'STOP_VOICE', feedback: 'Voice control turned off.' };
  }

  if (text.includes('all grades') || text.includes('show all grades')) {
    return {
      type: 'SELECT_GRADE',
      grade: 'all',
      feedback: 'Showing all grades 1 to 12.',
    };
  }

  // Match "grade 8" or "class 8" or "grade eight"
  const gradeDigitMatch = text.match(/(?:grade|class)\s+(\d{1,2})/);
  if (gradeDigitMatch?.[1]) {
    const num = Number(gradeDigitMatch[1]);
    if (num >= 1 && num <= 12) {
      return {
        type: 'SELECT_GRADE',
        grade: num,
        feedback: `Opened Grade ${num}.`,
      };
    }
  }

  for (const [word, num] of Object.entries(NUMBER_WORDS)) {
    if (text.includes(`grade ${word}`) || text.includes(`class ${word}`)) {
      return {
        type: 'SELECT_GRADE',
        grade: num,
        feedback: `Opened Grade ${num}.`,
      };
    }
  }

  // Subject filters
  for (const subj of SUBJECT_KEYWORDS) {
    if (text.includes(subj)) {
      const normalized = subj === 'math' ? 'Mathematics' : subj.replace(/\b\w/g, (c) => c.toUpperCase());
      return {
        type: 'SELECT_SUBJECT',
        subject: normalized,
        feedback: `Filtered by ${normalized}.`,
      };
    }
  }
  if (text.includes('all subjects')) {
    return {
      type: 'SELECT_SUBJECT',
      subject: 'All',
      feedback: 'Showing all subjects.',
    };
  }

  // Search commands
  const searchMatch = text.match(/^(?:search|find)\s+(.+)/);
  if (searchMatch?.[1]) {
    const q = searchMatch[1].trim();
    return {
      type: 'SEARCH',
      query: q,
      feedback: `Searching for ${q}.`,
    };
  }

  // Navigation
  if (
    text.includes('teacher') ||
    text.includes('classes') ||
    text.includes('upload pdf')
  ) {
    return {
      type: 'NAVIGATE',
      view: 'teacher',
      feedback: 'Opening Classes Login.',
    };
  }
  if (text.includes('admin')) {
    return {
      type: 'NAVIGATE',
      view: 'admin',
      feedback: 'Opening Admin Console.',
    };
  }
  if (text.includes('library') || text.includes('home')) {
    return {
      type: 'NAVIGATE',
      view: 'library',
      feedback: 'Opening Grade Library.',
    };
  }
  if (text.includes('control') || text.includes('hands free') || text.includes('calibration')) {
    return {
      type: 'NAVIGATE',
      view: 'accessibility',
      feedback: 'Opening Hands-Free Controls.',
    };
  }

  // Scrolling
  if (text.includes('scroll down') || text.includes('page down')) {
    return {
      type: 'SCROLL',
      direction: 'down',
      feedback: 'Scrolled down.',
    };
  }
  if (text.includes('scroll up') || text.includes('page up')) {
    return {
      type: 'SCROLL',
      direction: 'up',
      feedback: 'Scrolled up.',
    };
  }
  if (text.includes('top') || text.includes('back to top')) {
    return {
      type: 'SCROLL',
      direction: 'top',
      feedback: 'Scrolled to top.',
    };
  }

  // Theme
  if (text.includes('dark mode') || text.includes('night mode')) {
    return {
      type: 'THEME',
      theme: 'dark',
      feedback: 'Dark mode enabled.',
    };
  }
  if (text.includes('light mode') || text.includes('day mode')) {
    return {
      type: 'THEME',
      theme: 'light',
      feedback: 'Light mode enabled.',
    };
  }

  // Direct PDF / modal actions
  if (text.includes('preview') || text.includes('read pdf')) {
    return {
      type: 'CLICK_CMD',
      cmd: 'preview first pdf',
      feedback: 'Opening PDF preview.',
    };
  }
  if (
    text.includes('open pdf') ||
    text.includes('download pdf') ||
    text.includes('open first')
  ) {
    return {
      type: 'CLICK_CMD',
      cmd: 'open first pdf',
      feedback: 'Opening study PDF.',
    };
  }
  if (text.includes('close')) {
    return {
      type: 'CLICK_CMD',
      cmd: 'close preview',
      feedback: 'Closed preview.',
    };
  }

  return {
    type: 'UNKNOWN',
    feedback: `Heard "${raw.trim()}". Try "Grade 8", "Physics", or "Scroll down".`,
  };
}

export function speakFeedback(message: string) {
  if (!message || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.rate = 1.05;
  window.speechSynthesis.speak(utterance);
}
