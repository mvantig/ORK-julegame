// Quiz Row questions: Christmas and rowing trivia. The first answer is always the right one;
// the game shuffles the answers before showing them. Keep answers short (they sit in big boxes).
// To add a question, add a line. To translate later, copy this list into the Norwegian strings.

export interface QuizQuestion {
  q: string;
  /** The first answer is correct. */
  a: [string, string, string, string];
}

export const QUIZ: QuizQuestion[] = [
  // Christmas
  { q: 'Which reindeer has a red nose?', a: ['Rudolph', 'Dasher', 'Comet', 'Blitzen'] },
  { q: 'Who is the "julenisse"?', a: ['Santa Claus', 'A Christmas cake', 'A reindeer', 'A carol'] },
  { q: 'Pinnekjøtt is made from…', a: ['Lamb ribs', 'Pork belly', 'Cod', 'Reindeer'] },
  { q: 'Which country sends London its Trafalgar Square Christmas tree?', a: ['Norway', 'Sweden', 'Denmark', 'Finland'] },
  { q: 'What is hidden in Norwegian Christmas rice porridge?', a: ['An almond', 'A coin', 'A ring', 'A bean'] },
  { q: 'On which day do most Norwegians open their presents?', a: ['24 December', '25 December', '23 December', '6 January'] },
  { q: 'Which day is "lille julaften"?', a: ['23 December', '22 December', '26 December', '31 December'] },
  { q: 'What do Norwegian children leave out for the nisse?', a: ['Porridge', 'Milk and cookies', 'Carrots', 'Gingerbread'] },
  { q: 'How many gifts in total in "The Twelve Days of Christmas"?', a: ['364', '78', '144', '12'] },
  { q: '"Silent Night" was first sung in which country?', a: ['Austria', 'Germany', 'Switzerland', 'Norway'] },
  { q: 'What is Scrooge\'s first name in "A Christmas Carol"?', a: ['Ebenezer', 'Jacob', 'Bob', 'Timothy'] },
  { q: 'People kiss under which plant at Christmas?', a: ['Mistletoe', 'Holly', 'Ivy', 'Poinsettia'] },
  { q: 'How many points does a snowflake crystal usually have?', a: ['6', '5', '8', '4'] },
  { q: 'How many kinds of Christmas cookies is the Norwegian tradition?', a: ['Seven', 'Five', 'Ten', 'Twelve'] },
  { q: 'In "Jingle Bells", what kind of sleigh is it?', a: ['One-horse open', 'Two-reindeer', 'Golden', 'Big red'] },
  { q: 'Where did the decorated Christmas tree tradition start?', a: ['Germany', 'Norway', 'England', 'USA'] },
  // Rowing
  { q: 'How many rowers in an eight, not counting the cox?', a: ['8', '9', '4', '10'] },
  { q: 'How long is an Olympic rowing race?', a: ['2000 m', '1000 m', '1500 m', '5000 m'] },
  { q: 'The "catch" is when the blade…', a: ['Enters the water', 'Leaves the water', 'Is feathered', 'Hits a wave'] },
  { q: '"Catching a crab" means…', a: ['The blade gets stuck', 'Winning by a nose', 'A perfect stroke', 'Rowing one-handed'] },
  { q: 'On an erg, the "split" is the time for…', a: ['500 metres', '1 minute', '1 stroke', '100 metres'] },
  { q: 'In sculling, each rower has…', a: ['Two oars', 'One oar', 'No seat', 'A cox'] },
  { q: 'The Boat Race in London is between…', a: ['Oxford and Cambridge', 'Harvard and Yale', 'Oslo and Bergen', 'Eton and Harrow'] },
  { q: 'Rate 30 means…', a: ['30 strokes a minute', '30 s per 500 m', '30 watts', '30 km/h'] },
  { q: 'Which part of the body starts the drive?', a: ['Legs', 'Arms', 'Back', 'Shoulders'] },
  { q: 'At a low rate, which part of the stroke takes longer?', a: ['The recovery', 'The drive', 'Both the same', 'The catch'] },
  { q: 'How heavy an erg feels is shown by the…', a: ['Drag factor', 'Split', 'Rate', 'Ratio'] },
  { q: 'When the cox calls "Easy!", you…', a: ['Stop rowing', 'Row harder', 'Speed up', 'Swap seats'] },
  { q: 'Which Norwegian won Olympic single sculls gold in 2004 and 2008?', a: ['Olaf Tufte', 'Kjetil Borch', 'Nils Jakob Hoff', 'Kristoffer Brun'] },
  { q: 'Which seat sets the rhythm for the whole crew?', a: ['Stroke', 'Bow', 'Two', 'Cox'] },
];
