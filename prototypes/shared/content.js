/**
 * The site's copy, in one place, for every mockup variant.
 *
 * Every claim here is taken from `about me/projects.md` and `about me/experience_education.md` and
 * respects their corrections ledger. Variants may re-arrange, truncate and typeset this content, but
 * must NOT add numbers, titles, employers, tools or links that are not in this file.
 */
export const person = {
  name: 'Ashwin Pillai',
  tagline: 'I build systems for making sense of complicated things.',
  role: 'Data engineer',
  location: 'Melbourne, Australia',
  // From the owner's own mockup (mock-ups/Contact.png).
  email: 'ashwinrajesh@yahoo.com',
  github: { label: 'GitHub', handle: 'SharlEclair', url: 'https://github.com/SharlEclair' },
  linkedin: { label: 'LinkedIn', url: 'https://www.linkedin.com/in/ashwinrpillai' },
}

export const howIWork = {
  title: 'How I work',
  paragraphs: [
    'I get annoyed by things that are slow for no reason. Building a coursebook at Spectrum Tuition took 389.9 seconds. It now takes 34.2 seconds, and the output still matches the original.',
    'I don’t trust data until something has checked it, and I check the checks too. One audit led to 21 fixes and 68% fewer false alarms.',
    'I studied Computer Science with Honours in AI/ML, and I’m finishing a Master of Data Science at RMIT. Outside work I’m watching F1 tech breakdowns, or Paper Rex pushing into enemy spawn on defence.',
  ],
}

/**
 * The five featured projects, in display order. `animation` names the WebGL piece that belongs to the
 * project ('f1' | 'transit' | null). Projects with null need a lighter, variant-designed visual.
 */
export const projects = [
  {
    id: 'f1-pitwall',
    title: 'F1 Pitwall Platform',
    year: '2026',
    kind: 'Data platform',
    animation: 'f1',
    summary:
      'Formula 1 produces a lot of live timing data, and some of it is wrong. This pipeline collects it every week, checks it, and loads it into a cloud database without losing or altering a lap.',
    facts: [
      ['Laps accounted for', '84,140'],
      ['Race sessions', '88'],
      ['Data-quality checks', '23'],
    ],
    stack: ['AWS Lambda', 'S3', 'EventBridge', 'Polars', 'Snowflake', 'dbt', 'DuckDB', 'Power BI', 'GitHub Actions'],
    repo: 'https://github.com/SharlEclair/f1-pitwall-platform',
  },
  {
    id: 'transit-desert',
    title: 'Transit Desert',
    year: '2026',
    kind: 'Geospatial analysis',
    animation: 'transit',
    summary:
      'Some parts of a city are hard to get out of without a car. I split Mumbai into small squares, measured how long it takes to reach places from each one, then added the planned metro stations to see where trips get faster.',
    facts: [
      ['Grid squares', '10,000+'],
      ['Planned stations modelled', '177'],
      ['Squares with faster travel', '20.2%'],
    ],
    stack: ['H3', 'GTFS', 'OpenStreetMap', 'Conveyal R5', 'DuckDB', 'Python'],
    // The animation is an illustration: an A* search replayed over Melbourne streets, from RMIT to the
    // Albert Park circuit. The project itself studied Mumbai and used Conveyal R5, not A*. If a variant
    // captions the animation, it must say so in words like these.
    animationCaption: 'Illustration: an A* search replayed over Melbourne, RMIT to the Albert Park circuit.',
    repo: 'https://github.com/SharlEclair/transit-desert-platform',
  },
  {
    id: 'sql-agent',
    title: 'Self-Healing SQL Agent',
    year: '2026',
    kind: 'Agentic AI',
    animation: null,
    stages: ['SQL generator', 'Sandbox: error', 'SQL generator: retry', 'Validator'], // the README's names for the steps
    summary:
      'You ask in plain English, an AI writes the database query, and safety checks review it before it runs. If it fails, the tool diagnoses the error and fixes it itself.',
    facts: [
      ['Correct, first attempt', '9 / 10'],
      ['Correct, after self-healing', '10 / 10'],
      ['Automated tests', '45'],
    ],
    stack: ['Python', 'DuckDB', 'sqlglot', 'LLM'],
    repo: 'https://github.com/SharlEclair/home-credit-agent',
  },
  {
    // Figures: README of the repo. 2.6% = share of the weeks 21 to 23 test split between the two thresholds (2.57%).
    id: 'fraud-investigator',
    title: 'Card Fraud Investigator',
    year: '2026',
    kind: 'Machine learning',
    animation: null,
    stages: ['Stage 1: LightGBM router', 'Stage 2: Qwen3.5-4B investigator'], // the README's names for the two checks
    summary:
      'Most card payments are easy to call, so a fast model approves or blocks those straight away. The uncertain few go to a language model that reads the case before deciding. It improved most when I gave it more to read: the first model’s reasons and the card’s recent history.',
    facts: [
      ['Transactions in the dataset', '590,540'],
      ['Uncertain, sent to the AI', '2.6%'],
      ['Automated tests', '43'],
    ],
    stack: ['Python', 'LightGBM', 'SHAP', 'Qwen3.5-4B', 'LoRA', 'FastAPI'],
    repo: 'https://github.com/SharlEclair/ieee-cis-fraud-rlvr',
  },
  {
    id: 'harvest-surprise',
    title: 'Harvest Surprise',
    year: '2026',
    kind: 'Research',
    animation: null,
    summary:
      'Can free satellite photos say anything about the economy? I measured three California reservoirs from orbit. The readings tracked the real water levels closely, and helped predict how much rice farmers plant, even in years the model hadn’t seen.',
    facts: [],
    stack: ['Sentinel-2', 'Planetary Computer', 'Python', 'FastAPI', 'DuckDB'],
    repo: 'https://github.com/SharlEclair/harvest-surprise',
  },
]

/**
 * Additional work for the future /projects archive. One line each, no claims beyond these.
 */
export const archive = [
  { title: 'F1 Strategy Engine', kind: 'Simulation', year: '2026', line: 'Could an undercut have won Monza 2024? 10,000 race permutations evaluated in about 0.2 seconds; it comes out close to a coin toss (53.77%).', repo: 'https://github.com/SharlEclair/f1-strategy-engine' },
  { title: 'MILP Roster Optimizer', kind: 'Optimisation', year: '2026', line: 'An exact fantasy-roster optimiser for the Valorant Champions Tour. Mean solve time 8.76 ms on a 28-player pool.', repo: 'https://github.com/SharlEclair/vct-prediction-engine' },
  { title: 'AssignMate', kind: 'Team hackathon', year: '2026', line: 'An assignment workspace with a rule-based AI guardrail that refuses by default. Built with a team; 765 tests.', repo: 'https://github.com/SharlEclair/rmit-hackathon' },
  { title: 'Retail Supplier Scorecard', kind: 'Exercise', year: '2026', line: 'A weekly supplier scorecard on public sample data with Power Query, Excel and Power Automate.' },
]

export const work = [
  {
    role: 'Data Engineer',
    org: 'Spectrum Tuition',
    note: 'RMIT industry capstone',
    dates: 'Jul 2026 to present',
    place: 'Melbourne',
    points: [
      'Made a coursebook build 11 times faster, from 389.9 seconds to 34.2, by running the AI steps in parallel and testing that the output matched the original.',
      'Audited the platform’s automatic quality checks on real tutor books and shipped 21 fixes. False alarms fell by 68%, and on a book the checks had never seen they fell from 345 to 3.',
      'Helped put the platform’s production website online, setting up the domain, hosting and database.',
    ],
  },
  {
    role: 'Data Analytics Engineer',
    org: 'Embin Technologies',
    note: null,
    dates: 'Dec 2023 to Apr 2024',
    place: 'Mumbai',
    points: [
      'Cut manual reporting time by 40% by designing dashboards that operational managers could drill into, and walking them through how to use them.',
      'Reduced device-level data errors by 25% by finding that sensor readings were drifting out of calibration.',
      'Built automated pipelines that cleaned IoT sensor data and showed occupancy and peak-demand patterns across 40+ facilities.',
    ],
  },
]

export const education = [
  {
    role: 'Master of Data Science',
    org: 'RMIT University',
    dates: 'Mar 2025 to Dec 2026',
    place: 'Melbourne',
    points: [
      'Future Leaders Scholarship recipient (20% tuition reduction).',
      'Applied coursework in data visualisation, databases, analytics and data wrangling, with the capstone above as the industry project.',
    ],
  },
]

export const skills = [
  ['Languages', 'Python, SQL, R, JavaScript'],
  ['Data engineering', 'AWS (S3, Lambda, EventBridge), Snowflake, dbt, DuckDB, Polars, FastAPI, Docker'],
  ['Analysis and ML', 'Pandas, scikit-learn, LightGBM, PyMC, time series'],
  ['BI', 'Power BI (DAX), Tableau, Streamlit'],
]

/** Section ids every variant must expose as anchors, so navigation and deep links are comparable. */
export const sections = [
  { id: 'top', label: 'Intro' },
  { id: 'approach', label: 'How I work' },
  { id: 'projects', label: 'Projects' },
  { id: 'experience', label: 'Experience' },
  { id: 'contact', label: 'Contact' },
]
