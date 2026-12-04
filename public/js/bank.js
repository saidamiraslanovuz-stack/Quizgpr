// Built-in practice questions for Learning Mode. Works offline, no AI needed.
// answer = 0-based index of the correct option.

export const CATEGORIES = ['science', 'geography', 'history', 'math', 'tech', 'language'];

export const BANK = [
  // Science
  { c: 'science', q: 'What is the chemical symbol for gold?', options: ['Ag', 'Au', 'Gd', 'Go'], answer: 1, explanation: 'Gold’s symbol Au comes from its Latin name, aurum. Ag is silver.' },
  { c: 'science', q: 'Which organelle is known as the “powerhouse of the cell”?', options: ['Nucleus', 'Ribosome', 'Mitochondrion', 'Golgi apparatus'], answer: 2, explanation: 'Mitochondria produce most of the cell’s ATP through cellular respiration, which supplies energy.' },
  { c: 'science', q: 'Which gas do plants take in from the air for photosynthesis?', options: ['Oxygen', 'Carbon dioxide', 'Nitrogen', 'Hydrogen'], answer: 1, explanation: 'Plants absorb CO₂ and, using light energy and water, turn it into glucose, releasing oxygen as a by-product.' },
  { c: 'science', q: 'Approximately how fast does light travel in a vacuum?', options: ['3,000 km/s', '30,000 km/s', '300,000 km/s', '3,000,000 km/s'], answer: 2, explanation: 'Light travels at about 299,792 km per second in a vacuum — roughly 300,000 km/s.' },
  { c: 'science', q: 'Which naturally occurring material is the hardest on the Mohs scale?', options: ['Quartz', 'Diamond', 'Iron', 'Topaz'], answer: 1, explanation: 'Diamond ranks 10, the top of the Mohs hardness scale, because of its strong carbon lattice.' },
  { c: 'science', q: 'Which planet is closest to the Sun?', options: ['Venus', 'Mercury', 'Mars', 'Earth'], answer: 1, explanation: 'Mercury orbits closest to the Sun, at an average of about 58 million km.' },
  { c: 'science', q: 'What is the pH of pure water at 25 °C?', options: ['0', '7', '10', '14'], answer: 1, explanation: 'Pure water is neutral, with a pH of 7: equal concentrations of H⁺ and OH⁻ ions.' },
  { c: 'science', q: 'Which blood cells carry oxygen around the body?', options: ['White blood cells', 'Red blood cells', 'Platelets', 'Plasma cells'], answer: 1, explanation: 'Red blood cells contain hemoglobin, a protein that binds oxygen in the lungs and releases it in tissues.' },

  // Geography
  { c: 'geography', q: 'What is the capital of Australia?', options: ['Sydney', 'Melbourne', 'Canberra', 'Perth'], answer: 2, explanation: 'Canberra was purpose-built as the capital as a compromise between rivals Sydney and Melbourne.' },
  { c: 'geography', q: 'Which is the largest ocean on Earth?', options: ['Atlantic', 'Indian', 'Pacific', 'Arctic'], answer: 2, explanation: 'The Pacific covers about a third of Earth’s surface — more than all land combined.' },
  { c: 'geography', q: 'Mount Everest lies on the border between which two countries?', options: ['India and Nepal', 'Nepal and China', 'China and Bhutan', 'Pakistan and China'], answer: 1, explanation: 'Everest sits on the border of Nepal and China (Tibet Autonomous Region).' },
  { c: 'geography', q: 'Istanbul spans which two continents?', options: ['Europe and Africa', 'Asia and Africa', 'Europe and Asia', 'Asia and Oceania'], answer: 2, explanation: 'The Bosphorus strait divides Istanbul between Europe and Asia.' },
  { c: 'geography', q: 'What is the capital of Canada?', options: ['Toronto', 'Ottawa', 'Vancouver', 'Montreal'], answer: 1, explanation: 'Ottawa, in Ontario, is Canada’s capital; Toronto is its largest city.' },
  { c: 'geography', q: 'Which is the largest hot desert in the world?', options: ['Gobi', 'Kalahari', 'Sahara', 'Arabian'], answer: 2, explanation: 'The Sahara covers about 9 million km² of North Africa. (Antarctica is the largest desert overall, but it is cold.)' },
  { c: 'geography', q: 'Which strait connects the Mediterranean Sea to the Atlantic Ocean?', options: ['Bosphorus', 'Strait of Gibraltar', 'Strait of Hormuz', 'Strait of Malacca'], answer: 1, explanation: 'The Strait of Gibraltar separates Spain from Morocco and links the Mediterranean to the Atlantic.' },
  { c: 'geography', q: 'Which river flows through Cairo?', options: ['Tigris', 'Nile', 'Euphrates', 'Jordan'], answer: 1, explanation: 'The Nile flows north through Cairo before reaching its delta on the Mediterranean.' },

  // History
  { c: 'history', q: 'In which year did World War II end?', options: ['1943', '1945', '1947', '1950'], answer: 1, explanation: 'WWII ended in 1945: Germany surrendered in May and Japan in September.' },
  { c: 'history', q: 'Who was the first person to walk on the Moon?', options: ['Buzz Aldrin', 'Neil Armstrong', 'Yuri Gagarin', 'Michael Collins'], answer: 1, explanation: 'Neil Armstrong stepped onto the Moon on 20 July 1969 during Apollo 11. Gagarin was the first human in space.' },
  { c: 'history', q: 'Who painted the Mona Lisa?', options: ['Michelangelo', 'Raphael', 'Leonardo da Vinci', 'Donatello'], answer: 2, explanation: 'Leonardo da Vinci painted the Mona Lisa in the early 1500s; it hangs in the Louvre.' },
  { c: 'history', q: 'In which year did the Ottomans conquer Constantinople?', options: ['1299', '1453', '1517', '1923'], answer: 1, explanation: 'Sultan Mehmed II took Constantinople in 1453, ending the Byzantine Empire.' },
  { c: 'history', q: 'In which year was the Republic of Türkiye proclaimed?', options: ['1919', '1920', '1923', '1938'], answer: 2, explanation: 'The Republic was proclaimed on 29 October 1923, with Mustafa Kemal Atatürk as its first president.' },
  { c: 'history', q: 'Which civilization built Machu Picchu?', options: ['Aztec', 'Maya', 'Inca', 'Olmec'], answer: 2, explanation: 'The Inca built Machu Picchu in the Peruvian Andes in the 15th century.' },
  { c: 'history', q: 'In which year did the Berlin Wall fall?', options: ['1985', '1989', '1991', '1993'], answer: 1, explanation: 'The Berlin Wall fell on 9 November 1989, leading to German reunification in 1990.' },
  { c: 'history', q: 'Who introduced movable-type printing to Europe around 1440?', options: ['Johannes Gutenberg', 'Isaac Newton', 'Galileo Galilei', 'Martin Luther'], answer: 0, explanation: 'Johannes Gutenberg’s printing press made books far cheaper and spread knowledge rapidly.' },

  // Math
  { c: 'math', q: 'What is the value of π rounded to two decimal places?', options: ['3.12', '3.14', '3.16', '3.41'], answer: 1, explanation: 'π ≈ 3.14159…, which rounds to 3.14.' },
  { c: 'math', q: 'What is the square root of 144?', options: ['11', '12', '14', '16'], answer: 1, explanation: '12 × 12 = 144, so √144 = 12.' },
  { c: 'math', q: 'What is the sum of the interior angles of a triangle?', options: ['90°', '180°', '270°', '360°'], answer: 1, explanation: 'In Euclidean geometry the three interior angles of any triangle add up to 180°.' },
  { c: 'math', q: 'What is 15% of 200?', options: ['15', '20', '30', '35'], answer: 2, explanation: '15% = 0.15, and 0.15 × 200 = 30.' },
  { c: 'math', q: 'Which of these numbers is prime?', options: ['21', '27', '29', '33'], answer: 2, explanation: '29 has no divisors other than 1 and itself. 21 = 3×7, 27 = 3×9, 33 = 3×11.' },
  { c: 'math', q: 'Solve for x: 3x + 5 = 20', options: ['x = 3', 'x = 5', 'x = 6', 'x = 25/3'], answer: 1, explanation: 'Subtract 5: 3x = 15. Divide by 3: x = 5.' },
  { c: 'math', q: 'What is the area of a circle with radius 3?', options: ['6π', '9π', '3π', '12π'], answer: 1, explanation: 'Area = πr² = π × 3² = 9π. (6π is the circumference.)' },
  { c: 'math', q: 'What is 2 to the power of 10?', options: ['512', '1000', '1024', '2048'], answer: 2, explanation: 'Doubling ten times from 1 gives 1024 — which is why a kibibyte is 1024 bytes.' },

  // Technology
  { c: 'tech', q: 'What does CPU stand for?', options: ['Central Processing Unit', 'Computer Personal Unit', 'Central Program Utility', 'Core Processing Utility'], answer: 0, explanation: 'The Central Processing Unit executes program instructions — the “brain” of a computer.' },
  { c: 'tech', q: 'What does HTML stand for?', options: ['HyperText Markup Language', 'High Transfer Machine Language', 'Hyperlink Text Management Language', 'Home Tool Markup Language'], answer: 0, explanation: 'HTML — HyperText Markup Language — structures the content of web pages.' },
  { c: 'tech', q: 'What is the binary number 1010 in decimal?', options: ['8', '10', '12', '1010'], answer: 1, explanation: '1010₂ = 1×8 + 0×4 + 1×2 + 0×1 = 10.' },
  { c: 'tech', q: 'How many bits are in one byte?', options: ['4', '8', '16', '32'], answer: 1, explanation: 'A byte is 8 bits, giving 256 possible values (0–255).' },
  { c: 'tech', q: 'What does the “S” in HTTPS stand for?', options: ['Server', 'Secure', 'Standard', 'Simple'], answer: 1, explanation: 'HTTPS is HTTP Secure: traffic is encrypted with TLS.' },
  { c: 'tech', q: 'RAM is what kind of memory?', options: ['Volatile', 'Permanent', 'Read-only', 'Optical'], answer: 0, explanation: 'RAM is volatile: it loses its contents when the power is turned off.' },
  { c: 'tech', q: 'Who is credited with inventing the World Wide Web?', options: ['Bill Gates', 'Tim Berners-Lee', 'Steve Jobs', 'Vint Cerf'], answer: 1, explanation: 'Tim Berners-Lee proposed the Web at CERN in 1989. Vint Cerf co-designed the internet’s TCP/IP protocols.' },
  { c: 'tech', q: 'Which data structure works on a Last-In, First-Out (LIFO) basis?', options: ['Queue', 'Stack', 'Array', 'Tree'], answer: 1, explanation: 'In a stack, the last item pushed is the first popped — like a stack of plates. Queues are FIFO.' },

  // Language & Arts
  { c: 'language', q: 'Who wrote “Romeo and Juliet”?', options: ['Charles Dickens', 'William Shakespeare', 'Jane Austen', 'Mark Twain'], answer: 1, explanation: 'William Shakespeare wrote the tragedy in the 1590s.' },
  { c: 'language', q: 'Which word is a synonym of “rapid”?', options: ['Slow', 'Quick', 'Calm', 'Late'], answer: 1, explanation: 'Rapid and quick both mean happening at high speed.' },
  { c: 'language', q: 'What is the plural of “child”?', options: ['Childs', 'Childes', 'Children', 'Childrens'], answer: 2, explanation: '“Child” has an irregular plural: children.' },
  { c: 'language', q: 'Which of these words is a noun?', options: ['Run', 'Beautiful', 'Happiness', 'Quickly'], answer: 2, explanation: '“Happiness” names a thing (a feeling). “Beautiful” is an adjective, “quickly” an adverb, “run” usually a verb.' },
  { c: 'language', q: 'Which composer wrote “Für Elise”?', options: ['Mozart', 'Bach', 'Beethoven', 'Chopin'], answer: 2, explanation: 'Ludwig van Beethoven composed “Für Elise” around 1810.' },
  { c: 'language', q: 'Vincent van Gogh was a painter from which country?', options: ['France', 'Belgium', 'Netherlands', 'Germany'], answer: 2, explanation: 'Van Gogh was Dutch, though he produced many famous works while living in France.' },
  { c: 'language', q: 'What is the antonym of “ancient”?', options: ['Old', 'Modern', 'Historic', 'Antique'], answer: 1, explanation: 'Ancient means very old; its opposite is modern.' },
  { c: 'language', q: 'How many lines does a traditional sonnet have?', options: ['10', '12', '14', '16'], answer: 2, explanation: 'A sonnet has 14 lines, typically in iambic pentameter.' },
];
