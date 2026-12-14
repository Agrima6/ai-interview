// The vocabulary the ATS checker knows: skills (with the other names people write them by), what a skill implies, which skills are
// close cousins, strong and weak resume wording, and the section names a resume parser expects. Plain data, no behaviour.
//
// A skill line is "Name|alias|alias". The first name is the one shown to the user. Short names (up to 3 letters) and the few that
// are also ordinary words are matched with their exact capitalisation, so "Go" the language is not every "go" in a sentence.

const RAW = {
    language: [
        'JavaScript|JS|ECMAScript|ES6', 'TypeScript|TS', 'Python', 'Java', 'C++|CPP', 'C#|CSharp', 'Go|Golang', 'Rust', 'Kotlin', 'Swift',
        'PHP', 'Ruby', 'Scala', 'R|R programming|R language', 'MATLAB', 'Perl', 'Dart', 'SQL', 'PL/SQL|PLSQL', 'T-SQL|TSQL',
        'Bash|Shell scripting', 'PowerShell', 'Objective-C', 'Groovy', 'Haskell', 'Elixir', 'Lua', 'VBA', 'COBOL', 'C',
    ],
    framework: [
        'React|React.js|ReactJS', 'Angular|AngularJS', 'Vue|Vue.js|VueJS', 'Svelte', 'Next.js|NextJS', 'Nuxt', 'Redux', 'jQuery',
        'Node.js|NodeJS|Node', 'Express|Express.js', 'NestJS', 'Django', 'Flask', 'FastAPI', 'Spring Boot|Spring Framework|Spring',
        'Hibernate', 'ASP.NET|ASP.NET Core', '.NET|.NET Core|dotnet', 'Laravel', 'Ruby on Rails|Rails', 'Bootstrap', 'Tailwind CSS|Tailwind',
        'Material UI|MUI', 'Sass|SCSS', 'Webpack', 'Vite', 'Three.js', 'Storybook',
    ],
    web: [
        'HTML|HTML5', 'CSS|CSS3', 'REST API|REST APIs|RESTful|REST', 'GraphQL', 'WebSockets', 'Microservices|Microservice', 'Serverless',
        'gRPC', 'API Design', 'Responsive Design', 'Web Accessibility|WCAG|a11y', 'PWA|Progressive Web App', 'OAuth|OAuth2', 'JWT',
        'Event-Driven Architecture', 'Message Queue|Message Queues', 'SOAP',
    ],
    database: [
        'PostgreSQL|Postgres', 'MySQL', 'MongoDB|Mongo', 'Redis', 'SQLite', 'Oracle Database|Oracle DB|Oracle', 'SQL Server|MSSQL|Microsoft SQL Server',
        'MariaDB', 'DynamoDB', 'Cassandra', 'Elasticsearch|Elastic Search', 'Firebase|Firestore', 'Neo4j', 'Snowflake', 'BigQuery', 'Redshift',
        'Databricks', 'NoSQL', 'Data Modeling|Data Modelling', 'Database Design', 'Query Optimization|Query Tuning', 'ETL', 'Data Warehouse|Data Warehousing',
    ],
    cloud: [
        'AWS|Amazon Web Services', 'Azure|Microsoft Azure', 'GCP|Google Cloud|Google Cloud Platform', 'AWS Lambda|Lambda', 'EC2', 'S3', 'Cloud Computing',
        'Heroku', 'Vercel', 'Cloudflare', 'DigitalOcean', 'OpenStack',
    ],
    devops: [
        'Docker', 'Kubernetes|K8s', 'Terraform', 'Ansible', 'Jenkins', 'GitHub Actions', 'GitLab CI|GitLab CI/CD', 'CircleCI',
        'CI/CD|CICD|Continuous Integration|Continuous Deployment|Continuous Delivery', 'Git', 'GitHub', 'GitLab', 'Bitbucket', 'Linux', 'Unix',
        'Nginx', 'Apache', 'Prometheus', 'Grafana', 'Datadog', 'Splunk', 'ELK Stack|ELK', 'Helm', 'ArgoCD', 'Infrastructure as Code|IaC',
        'DevOps', 'Site Reliability|SRE', 'Observability', 'Monitoring', 'Load Balancing', 'Networking', 'Virtualization|VMware',
    ],
    data: [
        'Pandas', 'NumPy', 'SciPy', 'Scikit-learn|sklearn', 'Matplotlib', 'Seaborn', 'Power BI|PowerBI', 'Tableau', 'Looker', 'Qlik|QlikView|Qlik Sense',
        'Excel|Microsoft Excel|MS Excel', 'Google Sheets', 'Apache Spark|Spark|PySpark', 'Hadoop', 'Hive', 'Kafka|Apache Kafka', 'Airflow|Apache Airflow',
        'dbt', 'Data Analysis|Data Analytics', 'Data Visualization|Data Visualisation', 'Statistics|Statistical Analysis', 'A/B Testing|AB Testing',
        'Data Mining', 'Data Cleaning|Data Wrangling', 'Business Intelligence|BI', 'Forecasting', 'Regression', 'Hypothesis Testing', 'SPSS', 'SAS',
        'Google Analytics', 'Mixpanel', 'Big Data', 'Data Engineering', 'Data Pipeline|Data Pipelines',
    ],
    ai: [
        'Machine Learning|ML', 'Deep Learning', 'TensorFlow', 'PyTorch', 'Keras', 'NLP|Natural Language Processing', 'Computer Vision',
        'LLM|LLMs|Large Language Models', 'Generative AI|GenAI', 'RAG|Retrieval Augmented Generation', 'Prompt Engineering', 'Hugging Face|HuggingFace',
        'OpenAI', 'LangChain', 'Transformers', 'Neural Networks', 'Reinforcement Learning', 'MLOps', 'Feature Engineering', 'Model Deployment', 'OpenCV',
        'XGBoost', 'Artificial Intelligence|AI', 'Recommendation Systems|Recommender Systems', 'Time Series',
    ],
    mobile: [
        'Android', 'iOS', 'React Native', 'Flutter', 'SwiftUI', 'Jetpack Compose', 'Xamarin', 'Mobile Development|Mobile App Development',
    ],
    testing: [
        'Unit Testing', 'Integration Testing', 'Selenium', 'Cypress', 'Playwright', 'Jest', 'Mocha', 'JUnit', 'PyTest', 'TestNG', 'Postman', 'JMeter',
        'Test Automation|Automation Testing', 'Manual Testing', 'QA|Quality Assurance', 'TDD|Test Driven Development', 'BDD|Behavior Driven Development',
        'Appium', 'Regression Testing', 'Performance Testing', 'UAT|User Acceptance Testing', 'Load Testing', 'Cucumber',
    ],
    security: [
        'Cybersecurity|Cyber Security|Information Security', 'Penetration Testing|Pentesting', 'OWASP', 'SIEM', 'Encryption', 'IAM|Identity and Access Management',
        'SOC', 'Network Security', 'Vulnerability Assessment', 'ISO 27001', 'SOC 2', 'GDPR', 'HIPAA', 'PCI DSS',
    ],
    design: [
        'UI/UX|UX Design|UI Design|User Experience|User Interface', 'Figma', 'Adobe XD', 'Sketch', 'Photoshop|Adobe Photoshop', 'Illustrator|Adobe Illustrator',
        'InDesign', 'Wireframing|Wireframes', 'Prototyping', 'User Research', 'Design Systems|Design System', 'Canva', 'Premiere Pro', 'After Effects', 'Video Editing',
    ],
    marketing: [
        'SEO|Search Engine Optimization', 'SEM|Search Engine Marketing', 'Google Ads|AdWords', 'Facebook Ads|Meta Ads', 'Social Media Marketing|SMM', 'Content Marketing',
        'Email Marketing', 'Marketing Automation', 'HubSpot', 'Mailchimp', 'Copywriting', 'Brand Management|Branding', 'Market Research', 'Lead Generation', 'CRM',
        'Salesforce', 'Zoho', 'Digital Marketing', 'Performance Marketing', 'Influencer Marketing', 'Content Strategy', 'Campaign Management', 'Customer Acquisition',
        'Growth Marketing|Growth Hacking', 'Public Relations|PR', 'Product Marketing', 'Event Management', 'WordPress', 'Shopify',
    ],
    sales: [
        'B2B Sales', 'B2C Sales', 'Sales Strategy', 'Account Management', 'Business Development', 'Cold Calling', 'Pipeline Management', 'Customer Success',
        'Key Account Management', 'Channel Sales', 'Territory Management', 'Upselling|Cross-selling', 'Sales Forecasting', 'Client Relationship|Client Relationships',
        'Lead Qualification', 'Inside Sales', 'Retail Sales', 'Customer Service', 'Customer Support', 'Call Center|Call Centre', 'Telecalling',
    ],
    finance: [
        'Financial Analysis', 'Financial Modeling|Financial Modelling', 'Budgeting', 'Accounting', 'Accounts Payable', 'Accounts Receivable', 'Bookkeeping',
        'Taxation', 'GST', 'TDS', 'Auditing|Audit', 'Tally', 'QuickBooks', 'SAP FICO|SAP FI', 'Bank Reconciliation|Reconciliation', 'Financial Reporting',
        'IFRS', 'GAAP', 'Ind AS', 'Valuation', 'Investment Banking', 'Risk Management', 'Credit Analysis', 'Treasury', 'Cost Accounting', 'Variance Analysis',
        'Compliance', 'Equity Research',
    ],
    hr: [
        'Recruitment|Talent Acquisition', 'Sourcing', 'Onboarding', 'Employee Engagement', 'Performance Management', 'Payroll', 'HRIS', 'Workday',
        'Compensation and Benefits|C&B', 'Employee Relations', 'Labor Law|Labour Law', 'Training and Development|L&D', 'HR Policies',
        'Applicant Tracking System|ATS', 'Interviewing', 'Succession Planning', 'HR Analytics', 'Talent Management', 'Statutory Compliance',
    ],
    operations: [
        'Supply Chain', 'Logistics', 'Procurement', 'Inventory Management', 'Vendor Management', 'Warehouse Management|Warehousing', 'SAP', 'SAP MM', 'SAP SD',
        'SAP PP', 'ERP', 'Demand Planning', 'Production Planning', 'Quality Control|QC', 'Process Improvement', 'Continuous Improvement', 'Lean Manufacturing',
        'Kaizen', '5S', 'Six Sigma|Lean Six Sigma', 'Root Cause Analysis|RCA', 'FMEA', 'SPC|Statistical Process Control', 'TPM|Total Productive Maintenance', 'OEE',
        'Just in Time|JIT', 'Kanban', 'Value Stream Mapping|VSM', 'ISO 9001', 'IATF 16949', 'ISO 14001', 'Material Planning', 'Import Export|Import/Export',
        'Fleet Management', 'Operations Management', 'Capacity Planning', 'Cost Reduction', 'Cycle Time Reduction',
    ],
    engineering: [
        'AutoCAD', 'SolidWorks', 'CATIA', 'Creo|Pro/E', 'Siemens NX', 'Fusion 360', 'ANSYS', 'Abaqus', 'Revit', 'STAAD Pro', 'Primavera', 'CAD', 'CAM', 'CAE',
        'FEA|Finite Element Analysis', 'CFD|Computational Fluid Dynamics', 'GD&T|Geometric Dimensioning and Tolerancing', 'PLC|PLC Programming', 'SCADA', 'HMI',
        'Allen Bradley', 'Arduino', 'Raspberry Pi', 'Embedded Systems', 'Embedded C', 'RTOS', 'Microcontrollers', 'PCB Design', 'Altium', 'Verilog', 'VHDL', 'FPGA',
        'Simulink', 'LabVIEW', 'IoT|Internet of Things', 'Industrial Automation', 'Robotics', 'Mechatronics', 'CNC|CNC Machining', 'Injection Moulding|Injection Molding',
        'Tool Design', 'Die Design', 'Mold Design|Mould Design', 'Sheet Metal', 'Welding', 'Casting', 'Heat Treatment', 'Metrology', 'CMM', 'Hydraulics', 'Pneumatics',
        'Thermodynamics', 'Fluid Mechanics', 'Machine Design', 'Plastic Processing', 'Preventive Maintenance', 'Predictive Maintenance', 'Electrical Design', 'Power Systems',
        'Circuit Design', 'Control Systems', 'Instrumentation', 'HVAC', 'Structural Analysis', 'Product Design', 'Reverse Engineering', '3D Printing|Additive Manufacturing',
        'DFMEA', 'PFMEA', 'APQP', 'PPAP', 'Control Plan', 'MSA|Measurement System Analysis', '8D', '7 QC Tools|Seven QC Tools', 'Poka-Yoke|Poka Yoke', 'Gemba',
        'Autonomous Maintenance', 'EHS|HSE|Health and Safety', 'Safety Management', 'Technical Drawing|Engineering Drawing',
    ],
    method: [
        'Agile', 'Scrum', 'Jira', 'Confluence', 'Trello', 'Asana', 'Slack', 'Waterfall', 'SDLC', 'Code Review', 'Pair Programming', 'System Design', 'Design Patterns',
        'Data Structures', 'Algorithms', 'OOP|Object Oriented Programming|Object-Oriented Programming', 'Version Control', 'Technical Documentation',
        'Project Management', 'Program Management', 'Product Management', 'Roadmapping|Product Roadmap', 'Requirements Gathering', 'Business Analysis', 'Stakeholder Management',
        'Risk Assessment', 'Change Management', 'Budget Management', 'Vendor Negotiation', 'Process Mapping',
    ],
    cert: [
        'PMP', 'Prince2', 'Scrum Master|CSM|PSM', 'CISSP', 'CEH', 'CompTIA', 'ITIL', 'Six Sigma Green Belt|Green Belt', 'Six Sigma Black Belt|Black Belt', 'CFA', 'CPA', 'CMA', 'ACCA',
        'AWS Certified|AWS Certification', 'Azure Certified|Azure Certification',
    ],
    soft: [
        'Communication|Communication Skills', 'Leadership', 'Teamwork|Team Collaboration|Collaboration', 'Problem Solving', 'Critical Thinking', 'Time Management', 'Adaptability',
        'Creativity', 'Decision Making', 'Conflict Resolution', 'Mentoring|Coaching', 'Presentation Skills|Presentation', 'Public Speaking', 'Analytical Skills|Analytical Thinking',
        'Attention to Detail', 'Ownership', 'Customer Focus', 'Cross-functional Collaboration|Cross Functional', 'Strategic Thinking', 'Negotiation', 'Emotional Intelligence',
        'Multitasking', 'Interpersonal Skills', 'Written Communication', 'Verbal Communication', 'Team Management|People Management',
    ],
}

export const CATEGORY_LABEL = {
    language: 'Programming language', framework: 'Framework', web: 'Web and APIs', database: 'Data storage', cloud: 'Cloud', devops: 'DevOps and tooling', data: 'Data and analytics',
    ai: 'AI and ML', mobile: 'Mobile', testing: 'Testing and QA', security: 'Security', design: 'Design', marketing: 'Marketing', sales: 'Sales and service', finance: 'Finance',
    hr: 'HR and talent', operations: 'Operations and quality', engineering: 'Engineering', method: 'Methods and management', cert: 'Certification', soft: 'Soft skill',
}

// How much a missing skill of this kind matters for a match: a named technology outweighs a soft skill that every posting lists.
export const CATEGORY_WEIGHT = { soft: 0.35, method: 0.8, cert: 0.85, web: 0.9 }

// Written exactly as given (never matched in another capitalisation): ordinary words that are also skill names, and one-letter names.
const CASE_SENSITIVE = new Set(['Go', 'R', 'C', 'SOC', 'BI', 'PR', 'QA', 'QC', 'ML', 'AI', 'JS', 'TS', 'SAS', 'ATS', 'RAG', 'PLC', 'CAD', 'CAM', 'CAE', 'IAM', 'CRM', 'ERP', 'SAP', 'HMI', 'SEO', 'SEM', 'OOP', 'GST', 'TDS', 'SQL', 'EC2', 'S3', 'ES6', 'CPP', 'IaC', 'SRE', 'HSE', 'EHS', 'LLM', 'LLMs', 'NLP', 'ETL', 'TPM', 'JIT', 'VSM', 'RCA', 'SPC', 'MSA', '8D', '5S', 'Node', 'Express', 'Spring', 'Sketch', 'Transformers', 'Mocha', 'Apache', 'Rails', 'Mongo', 'Lambda', 'Confluence', 'Slack', 'Tally', 'Welding', 'Casting', 'Valuation', 'Treasury', 'Compliance', 'Sourcing', 'Payroll', 'Onboarding'].filter((x) => x.length <= 3 || /^(Go|Node|Express|Spring|Sketch|Transformers|Mocha|Apache|Rails|Mongo|Lambda|Confluence|Slack|Tally)$/.test(x)))

const strip = (s) => s.trim()

export const SKILLS = []
const seen = new Set()
for (const [cat, lines] of Object.entries(RAW)) {
    for (const line of lines) {
        const [name, ...aliases] = line.split('|').map(strip)
        const key = name.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        SKILLS.push({ name, cat, aliases, weight: CATEGORY_WEIGHT[cat] ?? 1 })
    }
}
export const SKILL_BY_NAME = new Map(SKILLS.map((s) => [s.name, s]))
export const isCaseSensitive = (term) => CASE_SENSITIVE.has(term) || (term.length <= 2 && /[A-Z]/.test(term))

// Having the first skill means the second is in use too (Next.js is React is JavaScript), so it counts, a little less than saying it outright.
export const IMPLIES = {
    'Next.js': ['React', 'JavaScript'], React: ['JavaScript'], 'React Native': ['React', 'Mobile Development'], Redux: ['React'], TypeScript: ['JavaScript'],
    'Node.js': ['JavaScript'], Express: ['Node.js', 'JavaScript'], NestJS: ['Node.js', 'TypeScript'], Angular: ['TypeScript', 'JavaScript'], Vue: ['JavaScript'], jQuery: ['JavaScript'],
    'Spring Boot': ['Java'], Hibernate: ['Java'], JUnit: ['Java', 'Unit Testing'], Django: ['Python'], Flask: ['Python'], FastAPI: ['Python'], Pandas: ['Python', 'Data Analysis'],
    NumPy: ['Python'], 'Scikit-learn': ['Python', 'Machine Learning'], PyTorch: ['Python', 'Deep Learning', 'Machine Learning'], TensorFlow: ['Deep Learning', 'Machine Learning'],
    Keras: ['Deep Learning'], 'Deep Learning': ['Machine Learning'], 'Ruby on Rails': ['Ruby'], Laravel: ['PHP'], 'ASP.NET': ['C#', '.NET'], '.NET': ['C#'],
    'GitHub Actions': ['CI/CD', 'Git'], Jenkins: ['CI/CD'], 'GitLab CI': ['CI/CD', 'Git'], CircleCI: ['CI/CD'], GitHub: ['Git'], GitLab: ['Git'], Bitbucket: ['Git'],
    PostgreSQL: ['SQL'], MySQL: ['SQL'], 'SQL Server': ['SQL'], 'Oracle Database': ['SQL'], SQLite: ['SQL'], 'PL/SQL': ['SQL'], 'T-SQL': ['SQL'], MariaDB: ['SQL'],
    Flutter: ['Dart', 'Mobile Development'], Android: ['Mobile Development'], iOS: ['Mobile Development'], SwiftUI: ['Swift', 'iOS'], 'Jetpack Compose': ['Kotlin', 'Android'],
    Snowflake: ['Data Warehouse', 'SQL'], BigQuery: ['Data Warehouse', 'SQL'], Redshift: ['Data Warehouse', 'SQL'], 'Apache Spark': ['Big Data'], Hadoop: ['Big Data'],
    Tableau: ['Data Visualization'], 'Power BI': ['Data Visualization', 'Business Intelligence'], Looker: ['Data Visualization', 'Business Intelligence'],
    Selenium: ['Test Automation'], Cypress: ['Test Automation'], Playwright: ['Test Automation'], Appium: ['Test Automation'], Jest: ['Unit Testing'], PyTest: ['Unit Testing'],
    Scrum: ['Agile'], 'AWS Lambda': ['AWS', 'Serverless'], EC2: ['AWS'], S3: ['AWS'], Kubernetes: ['Docker'], Helm: ['Kubernetes'], ArgoCD: ['Kubernetes'], Terraform: ['Infrastructure as Code'],
    AutoCAD: ['CAD'], SolidWorks: ['CAD'], CATIA: ['CAD'], Creo: ['CAD'], 'Siemens NX': ['CAD'], 'Fusion 360': ['CAD'], DFMEA: ['FMEA'], PFMEA: ['FMEA'], 'CNC Machining': ['CNC'],
    'SAP MM': ['SAP'], 'SAP SD': ['SAP'], 'SAP PP': ['SAP'], 'SAP FICO': ['SAP'], 'Lean Six Sigma': ['Six Sigma'], 'Six Sigma Black Belt': ['Six Sigma'], 'Six Sigma Green Belt': ['Six Sigma'],
    'Accounts Payable': ['Accounting'], 'Accounts Receivable': ['Accounting'], Bookkeeping: ['Accounting'], 'Cost Accounting': ['Accounting'], 'Financial Modeling': ['Financial Analysis'],
    'Key Account Management': ['Account Management'], 'Inside Sales': ['Sales Strategy'], 'Talent Acquisition': ['Sourcing'], 'Injection Moulding': ['Plastic Processing'],
}

// Different tools for the same job: a different one from the same group earns partial credit, never full credit.
export const RELATED_GROUPS = [
    ['PostgreSQL', 'MySQL', 'SQL Server', 'Oracle Database', 'MariaDB', 'SQLite'],
    ['MongoDB', 'DynamoDB', 'Cassandra', 'Firebase'],
    ['React', 'Vue', 'Angular', 'Svelte'],
    ['AWS', 'Azure', 'GCP'],
    ['Docker', 'Kubernetes'],
    ['Jira', 'Asana', 'Trello'],
    ['Power BI', 'Tableau', 'Looker', 'Qlik'],
    ['Selenium', 'Cypress', 'Playwright'],
    ['Jenkins', 'GitHub Actions', 'GitLab CI', 'CircleCI'],
    ['Terraform', 'Ansible', 'Infrastructure as Code'],
    ['TensorFlow', 'PyTorch', 'Keras'],
    ['AutoCAD', 'SolidWorks', 'CATIA', 'Creo', 'Siemens NX', 'Fusion 360'],
    ['Flask', 'Django', 'FastAPI'],
    ['Express', 'NestJS', 'Django', 'Flask', 'FastAPI', 'Spring Boot', 'Laravel', 'Ruby on Rails', 'ASP.NET'],
    ['Snowflake', 'BigQuery', 'Redshift', 'Databricks'],
    ['Kafka', 'Airflow'],
    ['Salesforce', 'HubSpot', 'Zoho'],
    ['Tally', 'QuickBooks', 'SAP FICO'],
    ['Android', 'iOS', 'React Native', 'Flutter'],
    ['Figma', 'Adobe XD', 'Sketch'],
    ['Photoshop', 'Illustrator', 'InDesign', 'Canva'],
    ['Six Sigma', 'Lean Manufacturing', 'Kaizen', 'Continuous Improvement'],
    ['PLC', 'SCADA', 'HMI', 'Industrial Automation'],
    ['SEO', 'SEM', 'Google Ads', 'Digital Marketing'],
]

export const ACTION_VERBS = new Set(`accelerated achieved acquired adapted administered advised analyzed analysed architected assembled assessed audited authored automated balanced
benchmarked boosted briefed budgeted built calculated captured championed chaired clarified coached collaborated compiled completed composed conceived conducted configured
consolidated constructed consulted contributed controlled converted coordinated created cultivated customized debugged decreased defined delivered deployed designed detected developed
devised diagnosed directed discovered documented doubled drafted drove earned educated eliminated enabled encouraged engineered enhanced established estimated evaluated examined
executed expanded expedited facilitated finalized forecasted formulated founded generated guided handled headed identified implemented improved increased influenced informed initiated
innovated inspected installed instituted integrated interpreted interviewed introduced invented investigated launched led leveraged maintained managed marketed maximized measured
mentored migrated minimized modeled modelled modernized monitored motivated navigated negotiated negotiated operated optimized orchestrated organized originated outperformed overhauled
oversaw owned partnered performed pioneered planned prepared presented prioritized processed produced programmed promoted proposed prototyped provided published quantified raised
rebuilt received recommended reconciled recruited redesigned reduced refactored refined rehabilitated released remodeled renegotiated reorganized repaired replaced reported represented
researched resolved restructured retained revamped reviewed revised revitalized saved scaled scheduled screened secured selected served shaped shipped simplified simulated sold solved
sourced spearheaded specified standardized started steered streamlined strengthened structured succeeded summarized supervised supported surpassed synthesized systematized tailored
taught cut ran set grew sped slashed trimmed halved tripled awarded earned obtained tested tracked trained transformed translated troubleshot tuned unified upgraded utilized validated verified visualized won wrote`.split(/\s+/))

// Openings that say what the job was, not what the person did. Each maps to a stronger way to start the same sentence.
export const WEAK_OPENINGS = [
    { re: /^(was |were )?responsible for\s+/i, fix: 'Owned', why: '"Responsible for" lists a duty. Start with what you did and what came of it.' },
    { re: /^(was |were )?in charge of\s+/i, fix: 'Led', why: '"In charge of" lists a duty. Start with what you did.' },
    { re: /^worked on\s+/i, fix: 'Built', why: '"Worked on" hides your part. Say what you built, fixed or improved.' },
    { re: /^worked with\s+/i, fix: 'Partnered with', why: '"Worked with" says little. Say what the two of you achieved.' },
    { re: /^helped( to)?\s+/i, fix: 'Supported', why: '"Helped" understates your part. Say what you actually did.' },
    { re: /^assisted( in| with)?\s+/i, fix: 'Supported', why: '"Assisted" understates your part. Say what you delivered.' },
    { re: /^involved in\s+/i, fix: 'Contributed to', why: '"Involved in" does not show your part. Say what you did.' },
    { re: /^participated in\s+/i, fix: 'Contributed to', why: '"Participated in" does not show your part. Say what you did.' },
    { re: /^duties (included|were)\s+/i, fix: 'Delivered', why: '"Duties included" lists tasks. Show results instead.' },
    { re: /^tasked with\s+/i, fix: 'Delivered', why: '"Tasked with" describes the brief, not what you did.' },
    { re: /^(handled|dealt with)\s+/i, fix: 'Managed', why: 'Say how much you handled and how well.' },
]

export const FILLER_PHRASES = [
    'team player', 'hard working', 'hardworking', 'go-getter', 'go getter', 'self-starter', 'self starter', 'results-driven', 'results driven', 'detail-oriented', 'detail oriented',
    'dynamic', 'passionate', 'think outside the box', 'synergy', 'fast learner', 'quick learner', 'excellent communication skills', 'good communication skills', 'motivated individual',
    'seeking a challenging', 'to utilize my skills', 'references available', 'results oriented',
]

// Details a resume does not need (and that some employers must not use in hiring): they take space and can bias a decision.
export const PERSONAL_DETAIL_PATTERNS = [
    { id: 'dob', label: 'date of birth', re: /\b(date of birth|d\.?o\.?b\.?|born on)\b/i },
    { id: 'marital', label: 'marital status', re: /\bmarital status\b/i },
    { id: 'father', label: "father's name", re: /\bfather'?s? name\b/i },
    { id: 'religion', label: 'religion', re: /\breligion\b/i },
    { id: 'nationality', label: 'nationality', re: /\bnationality\s*:/i },
    { id: 'gender', label: 'gender', re: /\b(gender|sex)\s*:/i },
    { id: 'passport', label: 'passport number', re: /\bpassport (no|number)\b/i },
    { id: 'photo', label: 'photograph', re: /\b(passport[- ]size )?photo(graph)?\b/i },
    { id: 'declaration', label: 'declaration', re: /\bi hereby declare\b/i },
]

// Headings a parser looks for. A creative heading ("My Journey") is not read as a section, so the content under it may be lost.
export const SECTION_HEADINGS = {
    summary: ['summary', 'professional summary', 'career summary', 'profile', 'professional profile', 'objective', 'career objective', 'about me', 'executive summary', 'personal statement'],
    experience: ['experience', 'work experience', 'professional experience', 'employment history', 'work history', 'career history', 'employment', 'internships', 'internship experience', 'industrial experience',
        'relevant experience', 'professional background', 'industry experience', 'internship', 'training and internships', 'work experience and internships'],
    education: ['education', 'academic background', 'academic qualifications', 'educational qualifications', 'academics', 'qualifications', 'education and training', 'academic profile', 'education qualification', 'educational background'],
    skills: ['skills', 'technical skills', 'core competencies', 'key skills', 'skills and tools', 'technologies', 'tools and technologies', 'areas of expertise', 'competencies', 'it skills', 'technical proficiency',
        'skills summary', 'technical expertise', 'skill set', 'core skills', 'professional skills', 'software skills', 'tools'],
    projects: ['projects', 'academic projects', 'personal projects', 'key projects', 'selected projects', 'project experience', 'major projects', 'technical projects', 'project work', 'live projects'],
    certifications: ['certifications', 'certificates', 'licenses and certifications', 'courses', 'training', 'courses and certifications', 'professional certifications', 'certifications and courses', 'trainings'],
    achievements: ['achievements', 'awards', 'honors', 'honours', 'accomplishments', 'awards and achievements', 'achievements and awards', 'recognition', 'awards and honors', 'extracurricular activities', 'extracurricular', 'positions of responsibility', 'leadership'],
    publications: ['publications', 'research', 'research papers', 'patents'],
    languages: ['languages', 'language proficiency'],
    interests: ['interests', 'hobbies', 'hobbies and interests'],
    references: ['references'],
    declaration: ['declaration', 'personal details', 'personal information', 'personal profile'],
}

export const JOB_TITLE_WORDS = new Set(`engineer developer analyst manager intern designer consultant lead director architect specialist executive associate officer scientist administrator technician supervisor
coordinator trainee assistant head accountant programmer tester auditor planner strategist representative advisor agent operator inspector foreman fellow researcher recruiter writer editor marketer
technologist controller president partner owner founder professor lecturer teacher`.split(/\s+/))

export const SENIORITY = [
    { id: 'intern', re: /\b(intern|internship|trainee|apprentice|fresher|graduate|entry[- ]level)\b/i, level: 0 },
    { id: 'junior', re: /\b(junior|jr\.?|associate|assistant)\b/i, level: 1 },
    { id: 'mid', re: /\b(mid[- ]level|intermediate)\b/i, level: 2 },
    { id: 'senior', re: /\b(senior|sr\.?)\b/i, level: 3 },
    { id: 'lead', re: /\b(lead|principal|staff|architect)\b/i, level: 4 },
    { id: 'manager', re: /\b(manager|head of|head|director|vp|vice president|chief)\b/i, level: 5 },
]

export const DEGREES = [
    { id: 'phd', level: 5, re: /\b(ph\.?\s?d\.?|doctorate|doctor of philosophy)\b/i, label: 'Doctorate' },
    { id: 'masters', level: 4, re: /\b(master'?s?|m\.?\s?tech|m\.?\s?e\.?\b|m\.?\s?sc|m\.?\s?s\b|m\.?\s?b\.?\s?a|mba|m\.?\s?com|m\.?\s?a\.?\b|mca|pgdm|post[- ]?graduate)\b/i, label: "Master's degree" },
    { id: 'bachelors', level: 3, re: /\b(bachelor'?s?|b\.?\s?tech|b\.?\s?e\.?\b|b\.?\s?sc|b\.?\s?com|b\.?\s?a\.?\b|bca|bba|b\.?\s?arch|b\.?\s?pharm|undergraduate|b\.?\s?s\b|degree)\b/i, label: "Bachelor's degree" },
    { id: 'diploma', level: 2, re: /\b(diploma|polytechnic|iti|associate degree)\b/i, label: 'Diploma' },
    { id: 'school', level: 1, re: /\b(12th|hsc|higher secondary|senior secondary|10th|ssc|high school|cbse|icse)\b/i, label: 'School certificate' },
]

export const STOPWORDS = new Set(`a about above across after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each
few for from further had has have having he her here hers him his how i if in into is it its just may me might more most must my no nor not of off on once only or other our out over own same she should so some such
than that the their them then there these they this those through to too under until up us very was we were what when where which while who whom why will with within would you your yours ability able
experience years year work working works strong good excellent knowledge skills skill team role job candidate position company including include includes etc using use used well new will plus preferred required requirement requirements responsibilities
responsible looking join opportunity ideal proven demonstrated understanding developing develop develops across related relevant least minimum degree equivalent based must should highly high seeking need needed needs
day days time per one two three first make making ensure ensuring support providing provide variety various multiple able like get gets help helps part within environment business industry us our s`.split(/\s+/))

// Words that open job-ad sentences and are not skills, so a keyword finder must not offer them as keywords.
export const GENERIC_KEYWORD_STOP = new Set(`ability requirements qualifications responsibilities benefits description summary overview apply hiring employer equal opportunity employment location remote hybrid onsite full time part
time salary compensation package perks culture mission vision values diversity inclusion team teams member members people person individual individuals candidate candidates applicant applicants resume cv cover letter
application process interview offer relocation visa sponsorship status gender race religion age veteran disability national origin orientation looking seeking join growing fast paced dynamic innovative leading world class
global leader leaders customers customer clients client products product services service solutions solution projects project tasks task goals goal results result impact success successful growth future great amazing
exciting passionate motivated driven self starter collaborative collaborate collaboration partner partners stakeholders deliver delivers delivering deliverables quality high standards best practices practice
understand understanding knowledge familiarity exposure working hands proficiency proficient expertise expert strong solid deep broad wide excellent outstanding exceptional good great`.split(/\s+/))

// Verbs and level words that fill job ads: never offered as a keyword to add to a resume.
export const AD_VERBS_AND_LEVELS = new Set(`build builds building built design designs designing own owns owning run runs running ship ships shipping improve improves improving drive drives driving lead leads leading
manage manages managing deliver delivers delivering develop develops developing create creates creating write writes writing work works working make makes making help helps helping ensure ensures ensuring
provide provides providing maintain maintains maintaining mentor mentors mentoring review reviews reviewing monitor monitors handle handles handling carry carries perform performs performing collaborate
collaborates participate participates contribute contributes contributing identify identifies analyze analyzes report reports reporting prepare prepares preparing support supports supporting coordinate coordinates
senior junior lead principal staff graduate trainee fresher freshers entry level intern associate engineer engineers developer developers manager managers analyst analysts executive officer specialist
production backend frontend software hiring role roles candidates candidate`.split(/\s+/))

