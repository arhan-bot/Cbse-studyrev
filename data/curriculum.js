// Official curriculum data. Transcribed from the CBSE Senior Secondary Curriculum 2026-27 syllabus PDFs
// (cbseacademic.nic.in, folder CurriculumMain27/SecPart2). Units are the syllabus units; topics are the
// syllabus content lines. Project Work sections are not included.
// Add a new session by adding another entry to CURRICULA with its own session key and version.
export const CURRICULUM_SESSION = '2026-27';
export const CURRICULUM_VERSION = 1;

const SRC = 'CBSE Senior Secondary Curriculum 2026-27';
const u = (label, title, topics) => ({ label, title, topics });
const part = (name, units) => ({ name, units });

export const CURRICULUM = [
  // ---------------------------------------------------------------- ECONOMICS (030)
  {
    code: '030', classLevel: '11', name: 'Economics', source: SRC + ' – Economics (030)',
    parts: [
      part('Part A: Statistics for Economics', [
        u('Unit 1', 'Introduction', [
          'What is Economics?',
          'Meaning, scope, functions and importance of statistics in Economics',
        ]),
        u('Unit 2', 'Collection, Organisation and Presentation of Data', [
          'Collection of data – sources of data: primary and secondary',
          'How basic data is collected, with concepts of Sampling',
          'Methods of collecting data',
          'Important sources of secondary data: Census of India and National Sample Survey Organisation',
          'Organisation of Data: meaning and types of variables; Frequency Distribution',
          'Presentation of Data: Tabular Presentation',
          'Diagrammatic Presentation: geometric forms (bar diagrams and pie diagrams)',
          'Diagrammatic Presentation: frequency diagrams (histogram, polygon and Ogive)',
          'Diagrammatic Presentation: arithmetic line graphs (time series graph)',
        ]),
        u('Unit 3', 'Statistical Tools and Interpretation', [
          'Measures of Central Tendency: Arithmetic mean, Median and Mode',
          'Correlation: meaning and properties, scatter diagram',
          "Measures of correlation: Karl Pearson's method (two variables, ungrouped data)",
          "Spearman's rank correlation (non-repeated and repeated ranks)",
          'Introduction to Index Numbers: meaning, types (Wholesale Price Index, Consumer Price Index, index of industrial production), uses',
          'Inflation and Index Numbers; Simple Aggregative Method',
        ]),
      ]),
      part('Part B: Introductory Microeconomics', [
        u('Unit 4', 'Introduction', [
          'Meaning of microeconomics and macroeconomics; positive and normative economics',
          'What is an economy? Central problems of an economy: what, how and for whom to produce',
          'Production Possibility Frontier and Opportunity Cost',
        ]),
        u('Unit 5', "Consumer's Equilibrium and Demand", [
          "Consumer's equilibrium: Utility, Marginal Utility, Law of Diminishing Marginal Utility",
          "Conditions of consumer's equilibrium using marginal utility analysis",
          "Indifference curve analysis: the consumer's budget (budget set and budget line)",
          "Preferences of the consumer (indifference curve, indifference map) and conditions of consumer's equilibrium",
          'Demand: market demand, determinants of demand, demand schedule, demand curve and its slope',
          'Movement along and shifts in the demand curve',
          'Price elasticity of demand and factors affecting it',
          'Measurement of price elasticity of demand: percentage-change method and total expenditure method',
        ]),
        u('Unit 6', 'Producer Behaviour and Supply', [
          'Production Function: Short-Run and Long-Run',
          'Total Product, Average Product and Marginal Product',
          'Returns to a Factor',
          'Cost: short run costs (TC, TFC, TVC, AC, AFC, AVC, MC) and their relationships',
          'Revenue: Total Revenue, Average Revenue and Marginal Revenue and their relationship',
          "Producer's Equilibrium: meaning and conditions in terms of Marginal Revenue–Marginal Cost",
          'Supply: market supply, determinants of supply, supply schedule, supply curve and its slope',
          'Movements along and shifts in the supply curve',
          'Price elasticity of supply: measurement by percentage-change method',
        ]),
        u('Unit 7', 'Perfect Competition – Price Determination and Simple Applications', [
          'Perfect competition: features',
          'Determination of market equilibrium and effects of shifts in demand and supply (short run only)',
          'Simple applications of demand and supply: price ceiling, price floor',
        ]),
      ]),
    ],
  },
  {
    code: '030', classLevel: '12', name: 'Economics', source: SRC + ' – Economics (030)',
    parts: [
      part('Part A: Introductory Macroeconomics', [
        u('Unit 1', 'National Income and Related Aggregates', [
          'What is Macroeconomics?',
          'Basic concepts: consumption goods, capital goods, final goods, intermediate goods; stocks and flows; gross investment and depreciation',
          'Circular flow of income (two sector model)',
          'Methods of calculating National Income: Value Added or Product method, Expenditure method, Income method',
          'Aggregates: GNP, NNP, GDP and NDP at market price and factor cost; Real and Nominal GDP',
          'GDP Deflator, GDP and Welfare',
        ]),
        u('Unit 2', 'Money and Banking', [
          'Money: meaning and functions',
          'Supply of money: currency held by the public and net demand deposits held by commercial banks',
          'Money creation by the commercial banking system',
          'Central bank and its functions (example of the Reserve Bank of India)',
          'Control of credit: Bank Rate, CRR, SLR, Repo Rate, Reverse Repo Rate, Open Market Operations, Margin requirement',
        ]),
        u('Unit 3', 'Determination of Income and Employment', [
          'Aggregate demand and its components',
          'Propensity to consume and propensity to save (average and marginal)',
          'Short-run equilibrium output; investment multiplier and its mechanism',
          'Meaning of full employment and involuntary unemployment',
          'Problems of excess demand and deficient demand; measures to correct them',
        ]),
        u('Unit 4', 'Government Budget and the Economy', [
          'Government budget: meaning, objectives and components',
          'Classification of receipts: revenue receipts and capital receipts',
          'Classification of expenditure: revenue expenditure and capital expenditure',
          'Balanced, Surplus and Deficit Budget; measures of government deficit',
        ]),
        u('Unit 5', 'Balance of Payments', [
          'Balance of payments account: meaning and components',
          'Balance of payments: Surplus and Deficit',
          'Foreign exchange rate: fixed and flexible rates and managed floating',
          'Determination of exchange rate in a free market',
          'Merits and demerits of flexible and fixed exchange rate',
          'Managed Floating exchange rate system',
        ]),
      ]),
      part('Part B: Indian Economic Development', [
        u('Unit 6', 'Development Experience (1947-90) and Economic Reforms since 1991', [
          'State of the Indian economy on the eve of independence',
          'Indian economic system and common goals of Five Year Plans',
          'Agriculture: main features, problems and policies (institutional aspects and new agricultural strategy)',
          'Industry: main features, problems and policies (IPR 1956; SSI – role and importance)',
          'Foreign trade: main features, problems and policies',
          'Economic Reforms since 1991: features and appraisals of liberalisation, globalisation and privatisation (LPG policy)',
          'Concepts of demonetization and GST',
        ]),
        u('Unit 7', 'Current Challenges facing Indian Economy', [
          'Human Capital Formation: how people become resource; role of human capital in economic development; growth of Education Sector in India',
          'Rural development: key issues – credit and marketing – role of cooperatives; agricultural diversification; alternative farming – organic farming',
          'Employment: growth and changes in work force participation rate in formal and informal sectors; problems and policies',
          'Sustainable Economic Development: meaning, effects of economic development on resources and environment, including global warming',
        ]),
        u('Unit 8', 'Development Experience of India – A Comparison with Neighbours', [
          'India and Pakistan',
          'India and China',
          'Issues: economic growth, population, sectoral development and other Human Development Indicators',
        ]),
      ]),
    ],
  },

  // ---------------------------------------------------------------- BUSINESS STUDIES (054)
  {
    code: '054', classLevel: '11', name: 'Business Studies', source: SRC + ' – Business Studies (054)',
    parts: [
      part('Part A: Foundations of Business', [
        u('Unit 1', 'Evolution and Fundamentals of Business', [
          'History of Trade and Commerce in India',
          'Business: meaning and characteristics',
          'Business, profession and employment: concept',
          'Objectives of business',
          'Classification of business activities: Industry and Commerce',
          'Industry: types – primary, secondary, tertiary',
          'Commerce: trade (internal, external; wholesale and retail) and auxiliaries to trade',
          'Business risk: concept',
        ]),
        u('Unit 2', 'Forms of Business Organisations', [
          'Sole Proprietorship: concept, merits and limitations',
          'Partnership: concept, types, merits and limitations, registration, partnership deed, types of partners',
          'Hindu Undivided Family Business: concept',
          'Cooperative Societies: concept, merits and limitations',
          'Company: concept, merits and limitations; types – Private, Public and One Person Company',
          'Formation of a company: stages, important documents',
          'Choice of form of business organisation',
        ]),
        u('Unit 3', 'Public, Private and Global Enterprises', [
          'Public sector and private sector enterprises: concept',
          'Forms of public sector enterprises: Departmental Undertakings, Statutory Corporations and Government Company',
          'Global Enterprises: features',
          'Joint venture',
          'Public private partnership: concept',
        ]),
        u('Unit 4', 'Business Services', [
          'Business services: meaning and types',
          'Banking: types of bank accounts – savings, current, recurring, fixed deposit and multiple option deposit account',
          'Banking services: Bank Draft, Bank Overdraft, Cash credit',
          'E-Banking: meaning, types of digital payments',
          'Insurance: principles; types – life, health, fire and marine insurance',
          'Postal Service: Mail, Registered Post, Parcel, Speed Post, Courier',
        ]),
        u('Unit 5', 'Emerging Modes of Business', [
          'E-business: concept, scope and benefits',
        ]),
        u('Unit 6', 'Social Responsibility of Business and Business Ethics', [
          'Concept of social responsibility',
          'Case for social responsibility',
          'Responsibility towards owners, investors, consumers, employees, government and community',
          'Role of business in environment protection',
          'Business Ethics: concept and elements',
        ]),
      ]),
      part('Part B: Finance and Trade', [
        u('Unit 7', 'Sources of Business Finance', [
          'Concept of business finance',
          "Owners' funds: equity shares, preference share, retained earnings",
          'Borrowed funds: debentures and bonds, loan from financial institutions and commercial banks, public deposits, trade credit, Inter Corporate Deposits (ICD)',
        ]),
        u('Unit 8', 'Small Business and Enterprises', [
          'Entrepreneurship Development (ED): concept, characteristics and need',
          'Process of ED: Start-up India Scheme, ways to fund start-up; Intellectual Property Rights and Entrepreneurship',
          'Small scale enterprise as defined by MSMED Act 2006',
          'Role of small business in India with special reference to rural areas',
          'Government schemes and agencies for small scale industries: NSIC and DIC',
        ]),
        u('Unit 9', 'Internal Trade', [
          'Internal trade: meaning and types; services rendered by a wholesaler and a retailer',
          'Types of retail trade: itinerant and small scale fixed shop retailers',
          'Large scale retailers: departmental stores, chain stores',
          'GST (Goods and Services Tax): concept and key features',
        ]),
        u('Unit 10', 'International Trade', [
          'International trade: concept and benefits',
          'Export trade: meaning and procedure',
          'Import trade: meaning and procedure',
          "Documents involved in international trade: indent, letter of credit, shipping order, shipping bills, mate's receipt (DA/DP)",
          'World Trade Organization (WTO): meaning and objectives',
        ]),
      ]),
    ],
  },
  {
    code: '054', classLevel: '12', name: 'Business Studies', source: SRC + ' – Business Studies (054)',
    parts: [
      part('Part A: Principles and Functions of Management', [
        u('Unit 1', 'Nature and Significance of Management', [
          'Management: concept, objectives and importance',
          'Management as Science, Art and Profession',
          'Levels of Management',
          'Management functions: planning, organising, staffing, directing and controlling',
          'Coordination: concept and importance',
        ]),
        u('Unit 2', 'Principles of Management', [
          'Principles of Management: concept and significance',
          "Fayol's principles of management",
          "Taylor's Scientific Management: principles and techniques",
        ]),
        u('Unit 3', 'Business Environment', [
          'Business Environment: concept and importance',
          'Dimensions of Business Environment: Economic, Social, Technological, Political and Legal',
          'Demonetization: concept and features',
        ]),
        u('Unit 4', 'Planning', [
          'Planning: concept, importance and limitation',
          'Planning process',
          'Single use and Standing Plans: Objectives, Strategy, Policy, Procedure, Method, Rule, Budget and Programme',
        ]),
        u('Unit 5', 'Organising', [
          'Organising: concept and importance',
          'Organising process',
          'Structure of organisation: functional and divisional',
          'Formal and informal organisation: concept',
          'Delegation: concept, elements and importance',
          'Decentralisation: concept and importance',
        ]),
        u('Unit 6', 'Staffing', [
          'Staffing: concept and importance',
          'Staffing as a part of Human Resource Management',
          'Staffing process',
          'Recruitment process',
          'Selection: process',
          'Training and Development: concept and importance; methods of training – on the job and off the job',
        ]),
        u('Unit 7', 'Directing', [
          'Directing: concept and importance',
          'Elements of Directing',
          "Motivation: concept, Maslow's hierarchy of needs, financial and non-financial incentives",
          'Leadership: concept, styles – authoritative, democratic and laissez faire',
          'Communication: concept, formal and informal communication; barriers to effective communication and how to overcome them',
        ]),
        u('Unit 8', 'Controlling', [
          'Controlling: concept and importance',
          'Relationship between planning and controlling',
          'Steps in process of control',
        ]),
      ]),
      part('Part B: Business Finance and Marketing', [
        u('Unit 9', 'Financial Management', [
          'Financial Management: concept, role and objectives',
          'Financial decisions: investment, financing and dividend – meaning and factors affecting',
          'Financial Planning: concept and importance',
          'Capital Structure: concept and factors affecting capital structure',
          'Fixed and Working Capital: concept and factors affecting their requirements',
        ]),
        u('Unit 10', 'Financial Markets', [
          'Financial Markets: concept',
          'Money Market: concept',
          'Capital market and its types (primary and secondary)',
          'Stock Exchange: functions and trading procedure',
          'Securities and Exchange Board of India (SEBI): objectives and functions',
        ]),
        u('Unit 11', 'Marketing', [
          'Marketing: concept, functions and philosophies',
          'Marketing Mix: concept and elements',
          'Product: branding, labelling and packaging',
          'Price: concept, factors determining price',
          'Physical Distribution: concept, components and channels of distribution',
          'Promotion: concept and elements – Advertising, Personal Selling, Sales Promotion and Public Relations',
        ]),
        u('Unit 12', 'Consumer Protection', [
          'Consumer Protection: concept and importance',
          'The Consumer Protection Act, 2019: meaning of consumer, rights and responsibilities, who can file a complaint, redressal machinery, remedies available',
          'Consumer awareness: role of consumer organisations and Non-Governmental Organisations (NGOs)',
        ]),
      ]),
    ],
  },

  // ---------------------------------------------------------------- ACCOUNTANCY (055)
  {
    code: '055', classLevel: '11', name: 'Accountancy', source: SRC + ' – Accountancy (055)',
    parts: [
      part('Part A: Financial Accounting – I', [
        u('Unit 1', 'Theoretical Framework', [
          'Introduction to Accounting',
          'Basic Accounting Terms',
          'Theory Base of Accounting: fundamental accounting assumptions, GAAP, basic accounting concepts',
          'System of Accounting; Basis of Accounting: cash basis and accrual basis',
          'Accounting Standards: applicability of AS and Indian Accounting Standards (IndAS)',
          'Goods and Services Tax (GST): characteristics and advantages',
        ]),
        u('Unit 2', 'Accounting Process', [
          'Voucher and Transactions: source documents, vouchers, accounting equation approach, rules of debit and credit',
          'Recording of Transactions: Books of Original Entry – Journal',
          'Special Purpose Books: Cash Book, Purchases book, Sales book, Purchases return book, Sales return book, Journal proper',
          'Ledger: format, posting, balancing of accounts',
          'Bank Reconciliation Statement',
          'Depreciation: meaning, features, need, causes, factors; Straight Line Method and Written Down Value Method',
          'Depreciation: methods of recording; treatment of disposal of asset',
          'Provisions and Reserves: types of reserves; difference between provisions and reserves',
          'Trial Balance: objectives, meaning and preparation',
          'Rectification of Errors: classification of errors, detection and rectification, suspense account',
        ]),
      ]),
      part('Part B: Financial Accounting – II', [
        u('Unit 3', 'Financial Statements of Sole Proprietorship', [
          'Financial Statements: meaning, objectives and importance',
          'Revenue and Capital Receipts; Revenue and Capital Expenditure; Deferred Revenue expenditure; opening journal entry',
          'Trading and Profit and Loss Account: Gross Profit, Operating profit and Net profit',
          'Balance Sheet: need, grouping and marshalling of assets and liabilities',
          'Adjustments in preparation of financial statements',
          'Incomplete Records: features, reasons and limitations; Statement of Affairs method',
        ]),
      ]),
    ],
  },
  {
    code: '055', classLevel: '12', name: 'Accountancy', source: SRC + ' – Accountancy (055)',
    parts: [
      part('Part A: Accounting for Partnership Firms and Companies', [
        u('Unit 1', 'Accounting for Partnership Firms', [
          'Partnership: features, Partnership Deed; provisions of the Indian Partnership Act 1932 in the absence of deed',
          'Fixed v/s fluctuating capital accounts',
          'Profit and Loss Appropriation Account: division of profit among partners, guarantee of profits',
          'Past adjustments (interest on capital, interest on drawing, salary and profit sharing ratio)',
          'Goodwill: meaning, nature, factors affecting and methods of valuation',
          'Reconstitution: change in the profit sharing ratio among existing partners',
          'Admission of a partner',
          'Retirement and death of a partner',
          'Dissolution of a partnership firm',
        ]),
        u('Unit 2', 'Accounting for Companies', [
          'Accounting for Share Capital: features and types of companies; share and share capital',
          'Issue and allotment of equity and preference shares; over and under subscription; calls in advance and arrears',
          'Private Placement, Employee Stock Option Plan (ESOP), Sweat Equity',
          'Forfeiture and re-issue of shares; disclosure of share capital in the Balance Sheet',
          'Accounting for Debentures: issue, redemption terms, collateral security, interest, writing off discount/loss',
        ]),
      ]),
      part('Part B: Financial Statement Analysis', [
        u('Unit 3', 'Analysis of Financial Statements', [
          'Financial statements of a Company: Statement of Profit and Loss and Balance Sheet (Schedule III)',
          'Financial Statement Analysis: meaning, significance, objectives, importance and limitations',
          'Tools: comparative statements, common size statements, ratio analysis, cash flow analysis',
          'Accounting Ratios: meaning, objectives, advantages, classification and computation',
          'Liquidity Ratios: Current ratio and Quick ratio',
          'Solvency Ratios: Debt to Equity, Total Asset to Debt, Proprietary, Interest Coverage, Debt to Capital Employed',
          'Activity Ratios: turnover ratios',
          'Profitability Ratios: Gross Profit, Operating, Operating Profit, Net Profit and Return on Investment',
        ]),
        u('Unit 4', 'Cash Flow Statement', [
          'Cash Flow Statement: meaning, objectives, benefits, cash and cash equivalents',
          'Classification of activities and preparation as per AS 3 (Revised) – Indirect Method only',
        ]),
      ]),
      part('Part B (alternative): Computerised Accounting', [
        u('Unit 4 (alternative)', 'Computerised Accounting', [
          'Overview of Computerised Accounting System',
          'Accounting Application of Electronic Spreadsheet',
          'Using Computerised Accounting System',
        ]),
      ]),
    ],
  },
];
