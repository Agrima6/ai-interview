// Campus-drive catalogue for the college workspace: well-known recruiters, each with a fresher-level question set
// that the college can edit before the interview. Reference content (not customer data). Logos are served from
// /company-logos/<id>.png (downloaded once from each company's public site icon); a letter tile shows if one is missing.

const intro = { text: 'Introduce yourself: your branch, your year, your strongest subject and one project you are proud of.', topic: 'Introduction' }
const close = { text: 'Tell me about a time you worked in a team, disagreed with someone, and how it was resolved.', topic: 'Teamwork' }

const co = (id, name, domain, sector, role, focus, specific) => ({
    id, name, domain, sector, role, focus,
    logo: `/company-logos/${id}.${id === 'cisco' ? 'svg' : 'png'}`,
    questions: [intro, ...specific.map(([text, topic]) => ({ text, topic })), close].map((q) => ({ ...q, timeLimit: 120, followUps: 1 })),
})

export const CAMPUS_SECTORS = ['IT services', 'Product & Big Tech', 'Consulting', 'Banking & Fintech', 'Startups & E-commerce', 'Hardware & Networking']

export const CAMPUS_COMPANIES = [
    co('accenture', 'Accenture', 'accenture.com', 'IT services', 'Associate Software Engineer', 'Fundamentals, communication, adaptability', [
        ['Explain the difference between an array and a linked list, and when you would pick each.', 'Data structures'],
        ['What is normalization in a database? Walk me through an example up to third normal form.', 'DBMS'],
        ['A client changes requirements two days before delivery. How do you respond as a junior team member?', 'Adaptability'],
        ['Why do you want to start your career in consulting and technology services?', 'Motivation'],
    ]),
    co('google', 'Google', 'google.com', 'Product & Big Tech', 'Software Engineer (University Grad)', 'Algorithms, problem solving, clear thinking', [
        ['Given a sorted array rotated at an unknown pivot, how would you search for a value in O(log n)? Explain your reasoning aloud.', 'Algorithms'],
        ['How would you detect a cycle in a linked list? What is the space and time cost of each approach?', 'Data structures'],
        ['Design a URL shortener at a basic level: what would you store and how would you generate the short code?', 'System thinking'],
        ['Tell me about the hardest problem you solved on your own and how you knew the solution was right.', 'Problem solving'],
    ]),
    co('microsoft', 'Microsoft', 'microsoft.com', 'Product & Big Tech', 'Software Engineer (Graduate)', 'DSA, OOP, design sense', [
        ['Explain the four pillars of object-oriented programming with a real example from your own project.', 'OOP'],
        ['How would you reverse a linked list, and how would you do it recursively?', 'Data structures'],
        ['What happens, step by step, when you type a URL into a browser and press Enter?', 'Networks'],
        ['Pick an app you use daily and tell me one thing you would improve and how you would test it.', 'Product sense'],
    ]),
    co('flipkart', 'Flipkart', 'flipkart.com', 'Startups & E-commerce', 'Software Development Engineer 1 (Campus)', 'DSA, low-level design, ownership', [
        ['How would you find the top K most frequently searched products from a stream of queries?', 'Algorithms'],
        ['Design the classes for a shopping cart: items, discounts, and checkout. What would you keep flexible?', 'Low-level design'],
        ['What is the difference between a process and a thread? Where would threads help an e-commerce site?', 'Operating systems'],
        ['Describe something you built end to end, and one decision in it you would now change.', 'Ownership'],
    ]),
    co('amazon', 'Amazon', 'amazon.com', 'Product & Big Tech', 'Software Development Engineer (Campus)', 'DSA plus Leadership Principles', [
        ['Given an array of integers, how would you find two numbers that add up to a target? Compare brute force with a hash map.', 'Algorithms'],
        ['Explain how a hash map works internally and what happens on a collision.', 'Data structures'],
        ['Tell me about a time you took ownership of something nobody asked you to fix.', 'Ownership'],
        ['Tell me about a time you had to learn something quickly to deliver on a deadline.', 'Learn and be curious'],
    ]),
    co('tcs', 'TCS', 'tcs.com', 'IT services', 'Assistant System Engineer (Ninja / Digital)', 'Programming basics, aptitude, communication', [
        ['Write, in words, a program to check whether a string is a palindrome. What edge cases would you test?', 'Programming'],
        ['What is the difference between a stack and a queue? Give one everyday example of each.', 'Data structures'],
        ['Explain SQL joins: what is the difference between inner and left join?', 'DBMS'],
        ['Are you comfortable relocating and working in shifts for a client? Why?', 'Flexibility'],
    ]),
    co('infosys', 'Infosys', 'infosys.com', 'IT services', 'Systems Engineer', 'Core CS, logical reasoning, learning agility', [
        ['What is the difference between method overloading and overriding? Show with a small example.', 'OOP'],
        ['Explain what an operating system does and name three of its main responsibilities.', 'Operating systems'],
        ['How would you debug a program that works on your laptop but crashes on the test server?', 'Debugging'],
        ['Why Infosys, and what would you like to have learned after your first year?', 'Motivation'],
    ]),
    co('wipro', 'Wipro', 'wipro.com', 'IT services', 'Project Engineer (Elite / Turbo)', 'Fundamentals, communication, attitude', [
        ['Explain what a primary key and a foreign key are, with an example from a college management system.', 'DBMS'],
        ['What are the basic differences between C++ and Java?', 'Programming'],
        ['Explain recursion to someone who has never programmed. Then name a problem it solves well.', 'Communication'],
        ['What are your strengths and one area you are actively working to improve?', 'Self-awareness'],
    ]),
    co('cognizant', 'Cognizant', 'cognizant.com', 'IT services', 'Programmer Analyst Trainee (GenC)', 'Coding basics, SQL, adaptability', [
        ['Describe the steps of the software development life cycle and where testing fits in.', 'SDLC'],
        ['Write a query in words to find the second highest salary in an employee table.', 'SQL'],
        ['What is an exception? How do you handle one, and why not just ignore it?', 'Programming'],
        ['How do you plan to keep your skills current once you start work?', 'Learning ability'],
    ]),
    co('capgemini', 'Capgemini', 'capgemini.com', 'IT services', 'Analyst (Campus)', 'Technical basics and professional communication', [
        ['What is the difference between TCP and UDP? Give a use case for each.', 'Networks'],
        ['Explain what an API is and how a mobile app uses one.', 'Fundamentals'],
        ['You are given a spreadsheet of 10,000 rows and one hour. How do you find duplicate entries?', 'Problem solving'],
        ['Describe a situation in which you had to explain something technical to a non-technical person.', 'Communication'],
    ]),
    co('deloitte', 'Deloitte', 'deloitte.com', 'Consulting', 'Analyst, Technology Consulting', 'Structured thinking, communication, business sense', [
        ['A retail client wants to reduce checkout wait time. How would you structure the problem before suggesting solutions?', 'Case thinking'],
        ['What is the difference between data and information? How would you present a sales dataset to a manager?', 'Data literacy'],
        ['Explain cloud computing in simple words and one risk a company should plan for.', 'Technology'],
        ['Why consulting over a pure product role at this point in your career?', 'Motivation'],
    ]),
    co('ibm', 'IBM', 'ibm.com', 'Hardware & Networking', 'Associate System Engineer', 'Fundamentals, cloud and AI awareness', [
        ['What is the difference between supervised and unsupervised learning? Give a simple example of each.', 'AI basics'],
        ['Explain virtualization and why companies use virtual machines or containers.', 'Cloud'],
        ['What is a deadlock? How can it be avoided?', 'Operating systems'],
        ['Tell me about a project where you had to read documentation to learn a tool you did not know.', 'Learning ability'],
    ]),
    co('oracle', 'Oracle', 'oracle.com', 'Product & Big Tech', 'Associate Software Developer', 'Databases, Java, core CS', [
        ['Explain ACID properties of a transaction with a banking example.', 'DBMS'],
        ['What is the difference between an index and a primary key? When can an index slow things down?', 'DBMS'],
        ['What are the differences between an interface and an abstract class in Java?', 'OOP'],
        ['How would you find and fix a slow SQL query?', 'Performance'],
    ]),
    co('adobe', 'Adobe', 'adobe.com', 'Product & Big Tech', 'Computer Scientist (Graduate)', 'Algorithms, design, creativity', [
        ['How would you check if two strings are anagrams? Compare sorting and counting approaches.', 'Algorithms'],
        ['Explain how undo and redo could be implemented in an editor. Which data structures would you use?', 'Design'],
        ['What is the difference between a binary tree and a binary search tree? Why do BSTs matter?', 'Data structures'],
        ['Show me a product you love: what makes its interface feel good to use?', 'Product sense'],
    ]),
    co('salesforce', 'Salesforce', 'salesforce.com', 'Product & Big Tech', 'Associate Member of Technical Staff', 'Core CS, cloud, customer focus', [
        ['What is multi-tenancy in a cloud application and what problems does it create?', 'Cloud'],
        ['Explain REST: what makes an API RESTful? Name the common HTTP methods and what each is for.', 'Web'],
        ['How would you design a simple contact-management table and its relationships?', 'DBMS'],
        ['Tell me about a time you helped a classmate or user solve a problem they were stuck on.', 'Customer focus'],
    ]),
    co('goldmansachs', 'Goldman Sachs', 'goldmansachs.com', 'Banking & Fintech', 'Engineering Analyst', 'Strong DSA, probability, precision', [
        ['You roll two dice. What is the probability that the sum is 8? Explain how you got it.', 'Aptitude'],
        ['How would you merge two sorted linked lists? What is the complexity?', 'Data structures'],
        ['What is the difference between a stack overflow and an out-of-memory error?', 'Fundamentals'],
        ['Walk me through how you would verify that a financial calculation your code produces is correct.', 'Attention to detail'],
    ]),
    co('jpmorgan', 'JPMorgan Chase', 'jpmorganchase.com', 'Banking & Fintech', 'Software Engineer Program', 'DSA, communication, ownership', [
        ['How would you design a rate limiter that allows 100 requests per minute per user?', 'Design'],
        ['Explain the difference between BFS and DFS and one problem for which each is the better choice.', 'Algorithms'],
        ['What does it mean for a system handling payments to be idempotent? Why does it matter?', 'Reliability'],
        ['Describe a time you made a mistake in a project and what you did about it.', 'Integrity'],
    ]),
    co('walmart', 'Walmart Global Tech', 'walmart.com', 'Startups & E-commerce', 'Software Engineer 1', 'DSA, SQL, scalability basics', [
        ['Given a list of orders, how would you find the customers who ordered more than three times in a month?', 'SQL'],
        ['How would you cache product details to make a page load faster? What can go wrong with caching?', 'System thinking'],
        ['Explain the difference between a list and a set, and when you would prefer a set.', 'Data structures'],
        ['What does clean code mean to you? Give one habit you follow.', 'Code quality'],
    ]),
    co('paytm', 'Paytm', 'paytm.com', 'Banking & Fintech', 'Software Engineer (Campus)', 'DSA, backend basics, reliability', [
        ['How would you prevent a user from being charged twice when they double-tap the pay button?', 'Reliability'],
        ['What is the difference between SQL and NoSQL databases? Where would you store transaction history?', 'Databases'],
        ['Explain what a REST API does when you press Pay in an app.', 'Web'],
        ['Why do you want to work in fintech and not in another domain?', 'Motivation'],
    ]),
    co('zomato', 'Zomato', 'zomato.com', 'Startups & E-commerce', 'Software Development Engineer (Campus)', 'Problem solving, ownership, speed', [
        ['How would you assign the nearest delivery partner to a new order? What data would you need?', 'Problem solving'],
        ['Explain what happens when many users order at the same time during a big match. What breaks first?', 'Scalability'],
        ['Given a string, how would you find the first non-repeating character?', 'Algorithms'],
        ['Tell me about something you shipped fast and what you cut to do it.', 'Ownership'],
    ]),
    co('swiggy', 'Swiggy', 'swiggy.com', 'Startups & E-commerce', 'Software Development Engineer (Campus)', 'DSA, design, product thinking', [
        ['How would you estimate the delivery time shown to the customer? List the inputs.', 'Problem solving'],
        ['Explain what a message queue is and why an order system might use one.', 'System thinking'],
        ['How do you find the kth largest element in an array? Compare approaches.', 'Algorithms'],
        ['If our search shows wrong results for a dish, how would you debug it?', 'Debugging'],
    ]),
    co('phonepe', 'PhonePe', 'phonepe.com', 'Banking & Fintech', 'Software Engineer 1 (Campus)', 'DSA, concurrency, correctness', [
        ['Two users send money to the same account at the same moment. What problems can occur and how do you avoid them?', 'Concurrency'],
        ['Explain the difference between synchronized code and asynchronous code.', 'Fundamentals'],
        ['How would you detect duplicate transactions in a list of a million records?', 'Algorithms'],
        ['How do you make sure a feature you wrote does not break existing ones?', 'Testing'],
    ]),
    co('razorpay', 'Razorpay', 'razorpay.com', 'Banking & Fintech', 'Software Development Engineer (Graduate)', 'Backend fundamentals, APIs, security', [
        ['What is the difference between authentication and authorization? Give an example of each in a payment app.', 'Security'],
        ['Why should you never store raw card numbers in your database? What do companies do instead?', 'Security'],
        ['Design a webhook: how would a payment provider notify a merchant, and what if the merchant is down?', 'Design'],
        ['What is a time you read someone else\'s code to fix a bug? What was your approach?', 'Code reading'],
    ]),
    co('hcltech', 'HCLTech', 'hcltech.com', 'IT services', 'Graduate Engineer Trainee', 'Fundamentals, networking, problem solving', [
        ['What are the layers of the OSI model? Name one protocol at each of two layers.', 'Networks'],
        ['What is the difference between a compiler and an interpreter?', 'Fundamentals'],
        ['Explain what a pointer is and one common mistake made with pointers.', 'Programming'],
        ['Why should we choose you over an equally qualified candidate?', 'Self-presentation'],
    ]),
    co('techmahindra', 'Tech Mahindra', 'techmahindra.com', 'IT services', 'Associate Software Engineer', 'Basics, communication, customer orientation', [
        ['What is the difference between GET and POST? Where would you use each?', 'Web'],
        ['Explain what version control is and the git commands you use most.', 'Tools'],
        ['How do you test a login page? List at least five cases.', 'Testing'],
        ['Tell me about a deadline you nearly missed and what you did.', 'Time management'],
    ]),
    co('ltimindtree', 'LTIMindtree', 'ltimindtree.com', 'IT services', 'Graduate Engineer Trainee', 'Core CS and logical thinking', [
        ['Write the logic to print the Fibonacci series. Then explain the recursive and iterative versions.', 'Programming'],
        ['What are joins in SQL? Give a case for each of the common types.', 'SQL'],
        ['What is multithreading? Describe a simple situation where it helps.', 'Fundamentals'],
        ['What do you do when you do not understand a task given to you?', 'Communication'],
    ]),
    co('samsung', 'Samsung R&D', 'samsung.com', 'Hardware & Networking', 'Software Engineer (R&D Institute)', 'Algorithms, embedded and OS fundamentals', [
        ['How does a dynamic array grow? What is the amortized cost of appending?', 'Data structures'],
        ['Explain memory layout of a C program: stack, heap, data and code.', 'Embedded / C'],
        ['How would you find the shortest path between two cells in a maze? Which algorithm and why?', 'Algorithms'],
        ['Tell me about a hardware or software project that did not behave as you expected, and how you found out why.', 'Debugging'],
    ]),
    co('intel', 'Intel', 'intel.com', 'Hardware & Networking', 'Graduate Technical Intern / Engineer', 'Digital logic, architecture, programming', [
        ['What is the difference between combinational and sequential circuits? Give one example of each.', 'Digital logic'],
        ['Explain what a cache is in a processor and why a cache miss is expensive.', 'Computer architecture'],
        ['How do you count the set bits in an integer? Show more than one approach.', 'Programming'],
        ['Describe a lab or project where you had to measure or verify something carefully.', 'Rigor'],
    ]),
    co('cisco', 'Cisco', 'cisco.com', 'Hardware & Networking', 'Software Engineer (Campus)', 'Networking, OS, data structures', [
        ['What is the difference between a switch, a router, and a hub?', 'Networks'],
        ['Explain how DNS works when you visit a site for the first time.', 'Networks'],
        ['What is subnetting and why do networks use it?', 'Networks'],
        ['How would you implement an LRU cache? Which structures would you combine?', 'Data structures'],
    ]),
    co('atlassian', 'Atlassian', 'atlassian.com', 'Product & Big Tech', 'Graduate Software Engineer', 'Code quality, collaboration, problem solving', [
        ['How would you design the data model for tasks with comments, assignees, and statuses?', 'Design'],
        ['Write, in words, how you would find the longest substring without repeating characters.', 'Algorithms'],
        ['What does a good code review look like? What would you check first?', 'Collaboration'],
        ['Describe a time you gave or received difficult feedback.', 'Values'],
    ]),
]

// ---- Programmes (what the student is studying) decide the questions: a BBA or law student is never asked DSA or OOPS. ----
const q = (text, topic) => ({ text, topic, timeLimit: 120, followUps: 1 })

export const STREAMS = {
    tech: { label: 'Engineering & computing', role: null },
    management: {
        label: 'Management', role: 'Management Trainee / Business Analyst',
        questions: (c) => [
            q('Introduce yourself: your programme, your specialisation and one achievement you are proud of.', 'Introduction'),
            q(`Why ${c}, and which business function there interests you most?`, 'Motivation'),
            q('A product is selling well in one city and poorly in another. How would you find out why and what would you recommend?', 'Business case'),
            q('Describe a team project or event you led. What was your role and what was the outcome?', 'Leadership'),
            q('How would you prioritise three urgent tasks from three different managers?', 'Prioritisation'),
            q('Tell me about a time you failed or got feedback that stung, and what you changed afterwards.', 'Resilience'),
        ],
    },
    commerce: {
        label: 'Commerce & finance', role: 'Finance & Accounts Associate',
        questions: (c) => [
            q('Introduce yourself: your degree, your strongest subject and one achievement you are proud of.', 'Introduction'),
            q(`Why do you want to start your finance career at ${c}?`, 'Motivation'),
            q('Explain the three financial statements and how they connect to each other.', 'Accounting'),
            q('What is the difference between revenue, profit and cash flow? Can a profitable company run out of cash?', 'Finance basics'),
            q('A reconciliation shows a small difference you cannot explain. What do you do?', 'Attention to detail'),
            q('Tell me about a time you worked under a tight deadline with accuracy at stake.', 'Time management'),
        ],
    },
    law: {
        label: 'Law', role: 'Legal Associate / Contract Analyst',
        questions: (c) => [
            q('Introduce yourself: your programme, an area of law you enjoy and one moot, internship or paper you are proud of.', 'Introduction'),
            q(`Why do you want to work in the legal or compliance function at ${c}?`, 'Motivation'),
            q('Explain the essentials of a valid contract. What makes a contract void or voidable?', 'Contract law'),
            q('A client wants to share customer data with a vendor. What legal and privacy points would you check first?', 'Data & compliance'),
            q('You find an error in a contract that was already signed. How do you raise it and with whom?', 'Judgement'),
            q('Describe a time you had to research a point of law quickly and explain it simply to a non-lawyer.', 'Communication'),
        ],
    },
    science: {
        label: 'Science & pharmacy', role: 'Analyst / Quality Associate',
        questions: (c) => [
            q('Introduce yourself: your subject, your best practical or project and what you learned from it.', 'Introduction'),
            q(`Why ${c}, and which role there fits your background?`, 'Motivation'),
            q('Describe a lab or research project: your hypothesis, method, result and what you would improve.', 'Projects'),
            q('How do you make sure your results are accurate and repeatable? What would you do if a result looked wrong?', 'Quality'),
            q('Explain a concept from your core subject to a first-year student.', 'Communication'),
            q('Tell me about a time you worked in a team on something that did not go to plan.', 'Teamwork'),
        ],
    },
    arts: {
        label: 'Design, media & arts', role: 'Content / Design / Operations Associate',
        questions: (c) => [
            q('Introduce yourself: your programme, your strongest skill and one piece of work you are proud of.', 'Introduction'),
            q(`Why ${c}, and what could you bring to it?`, 'Motivation'),
            q('Walk me through a project or portfolio piece: the brief, your process and the result.', 'Projects'),
            q('How do you take and use feedback on your work, especially when you disagree?', 'Feedback'),
            q('You have two days for a task that normally needs five. What do you cut and what do you protect?', 'Prioritisation'),
            q('Tell me about a time you collaborated with people from a different background or discipline.', 'Collaboration'),
        ],
    },
}

const prog = (value, stream, years, group) => ({ value, label: value, stream, years, group })
export const COLLEGE_PROGRAMMES = [
    prog('B.Tech / BE: Computer Science & Engineering', 'tech', 4, 'Engineering & computing'),
    prog('B.Tech / BE: Information Technology', 'tech', 4, 'Engineering & computing'),
    prog('B.Tech / BE: Artificial Intelligence & Data Science', 'tech', 4, 'Engineering & computing'),
    prog('B.Tech / BE: Electronics & Communication', 'tech', 4, 'Engineering & computing'),
    prog('B.Tech / BE: Electrical & Electronics', 'tech', 4, 'Engineering & computing'),
    prog('B.Tech / BE: Mechanical Engineering', 'tech', 4, 'Engineering & computing'),
    prog('B.Tech / BE: Civil Engineering', 'tech', 4, 'Engineering & computing'),
    prog('BCA', 'tech', 3, 'Engineering & computing'),
    prog('MCA', 'tech', 2, 'Engineering & computing'),
    prog('M.Tech', 'tech', 2, 'Engineering & computing'),
    prog('B.Sc (Computer Science / IT)', 'tech', 3, 'Engineering & computing'),
    prog('BBA', 'management', 3, 'Management'),
    prog('MBA / PGDM', 'management', 2, 'Management'),
    prog('BBA LLB (5-year integrated)', 'law', 5, 'Law'),
    prog('BA LLB (5-year integrated)', 'law', 5, 'Law'),
    prog('LLB (3-year)', 'law', 3, 'Law'),
    prog('LLM', 'law', 1, 'Law'),
    prog('B.Com / B.Com (Hons)', 'commerce', 3, 'Commerce & finance'),
    prog('M.Com', 'commerce', 2, 'Commerce & finance'),
    prog('BA Economics', 'commerce', 3, 'Commerce & finance'),
    prog('B.Sc (Physics / Chemistry / Maths / Biology)', 'science', 3, 'Science & pharmacy'),
    prog('M.Sc', 'science', 2, 'Science & pharmacy'),
    prog('B.Pharm', 'science', 4, 'Science & pharmacy'),
    prog('M.Pharm', 'science', 2, 'Science & pharmacy'),
    prog('BA / MA (Humanities)', 'arts', 3, 'Design, media & arts'),
    prog('B.Des / M.Des', 'arts', 4, 'Design, media & arts'),
    prog('Journalism & Mass Communication', 'arts', 3, 'Design, media & arts'),
]

const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th']
/** Study years (and the matching semesters) for a programme of `years` years. */
export const yearsFor = (years) => Array.from({ length: years }, (_, i) => {
    const last = i === years - 1
    return { value: last ? 'Final year' : `${ORDINAL[i]} year`, label: last ? `Final year (${ORDINAL[i]})` : `${ORDINAL[i]} year`, semesters: [i * 2 + 1, i * 2 + 2] }
}).reverse()

export const roleForStream = (stream, company) => (STREAMS[stream]?.role || company.role)
export const defaultQuestionsFor = (stream, company) => (stream === 'tech' ? company.questions.map((x) => ({ ...x })) : STREAMS[stream].questions(company.name))
