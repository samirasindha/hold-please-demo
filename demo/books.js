// The sample library. Titles, covers, lengths and star ratings are real (from Open Library).
// The reading history and every library answer are made up.
//
// Library answers are written short, and backend.js spells them out:
//   L ebook on Libby      A audiobook on Libby     C ebook on cloudLibrary
//   P paper copy          F free classic from Project Gutenberg
//   then copies in, or -days to wait. "L3" is three free now; "A-21" is a three week wait.
const b = (id, title, author, cover, year, pages, stars, count, genres, has, about, more = {}) => ({ id, title, author, cover, year, pages, stars, count, genres, has, about, ...more });
export const BOOKS = [
  // Want to read, newest first
  b("OL20893680W", "Piranesi", "Susanna Clarke", 15155469, 2020, 272, 4.3, 71, ["Fantasy", "Literary"], "L2 A1:6:58 P1.FIC.CLARKE", "A man lives alone in an endless house of statues and tides, and slowly works out why.", { holds: 88 }),
  b("OL21745884W", "Project Hail Mary", "Andy Weir", 15208263, 2021, 496, 4.5, 215, ["Science Fiction"], "L-35 A2:16:10 P3.SF.WEIR", "A science teacher wakes up on a spaceship with no memory and a very big job.", { holds: 412 }),
  b("OL20759125W", "Mexican Gothic", "Silvia Moreno-Garcia", 10239163, 2020, 352, 3.9, 34, ["Horror", "Gothic"], "L1 C1 P2.FIC.MORENO", "A socialite visits her newly married cousin in a mansion that seems to be listening.", { holds: 46 }),
  b("OL20656224W", "The House in the Cerulean Sea", "T. J. Klune", 15251605, 2019, 416, 4.4, 17, ["Fantasy", "Heartwarming"], "L-12 A1:12:12 P1.FIC.KLUNE", "A careful caseworker is sent to inspect an orphanage for magical children.", { holds: 130 }),
  b("OL20878311W", "The Thursday Murder Club", "Richard Osman", 15261057, 2020, 449, 3.7, 21, ["Mystery", "Humor"], "L4 A2:12:25 C2 P4.MYS.OSMAN", "Four friends in a retirement village solve cold cases, until a warm one turns up.", { holds: 97 }),
  b("OL3171069W", "The Haunting of Hill House", "Shirley Jackson", 12684825, 1959, 246, 4.0, 88, ["Horror", "Ghost stories"], "L2 A1:7:23 P1.FIC.JACKSON", "Four people spend a summer in a house with a bad reputation it has earned."),
  b("OL85892W", "Dracula", "Bram Stoker", 12622155, 1897, 384, 4.0, 270, ["Horror", "Classics"], "F345 A3:15:28 P2.FIC.STOKER", "Letters and diaries piece together what a visitor from Transylvania wants in England."),
  b("OL450063W", "Frankenstein", "Mary Shelley", 12621882, 1818, 240, 4.0, 238, ["Horror", "Classics", "Thought-provoking"], "F84 L6 P1.FIC.SHELLEY", "A student builds a living creature, then runs away from what he owes it."),
  b("OL471565W", "And Then There Were None", "Agatha Christie", 11172296, 1939, 223, 4.2, 195, ["Mystery", "Suspense"], "L1 A2:6:01 PT.MYS.CHRISTIE", "Ten strangers are invited to an island, and the guest list keeps getting shorter."),
  b("OL262454W", "The Hound of the Baskervilles", "Arthur Conan Doyle", 15148697, 1900, 208, 4.1, 67, ["Mystery", "Classics"], "F2852 A4:6:14 P1.MYS.DOYLE", "Sherlock Holmes looks into a family curse with very large paw prints."),
  b("OL36633W", "Rebecca", "Daphne du Maurier", 15782685, 1938, 386, 4.2, 59, ["Gothic", "Suspense", "Dark"], "L-9 A1:14:48 P1.FIC.DUMAURIER", "A shy new wife moves into a house where everyone is still loyal to the first one.", { watching: true }),
  b("OL19096402W", "The Silent Patient", "Alex Michaelides", 15105887, 2018, 350, 4.0, 233, ["Thriller", "Dark"], "L3 A-18 P3.FIC.MICHAELIDES", "A painter stops speaking after a crime, and a therapist is sure he can change that.", { holds: 64 }),
  b("OL66544W", "Persuasion", "Jane Austen", 15097269, 1817, 267, 4.1, 61, ["Romance", "Classics"], "F105 A2:8:26 PT.FIC.AUSTEN", "Eight years after saying no, Anne Elliot meets the captain again."),
  b("OL20734329W", "Beach Read", "Emily Henry", 12869734, 2020, 376, 3.7, 37, ["Romance", "Funny"], "L-20 A1:10:06 C1 P1.FIC.HENRY", "Two stuck writers with neighboring beach houses swap genres for the summer.", { holds: 73 }),
  b("OL16086747W", "The Night Circus", "Erin Morgenstern", 15779131, 2011, 509, 4.1, 74, ["Fantasy", "Romance"], "L2 A1:13:39 P2.FIC.MORGENSTERN", "Two young magicians compete inside a circus that only opens after dark."),
  b("OL59800W", "The Left Hand of Darkness", "Ursula K. Le Guin", 14920821, 1969, 304, 4.3, 59, ["Science Fiction", "Thought-provoking"], "L1 C1 P1.SF.LEGUIN", "An envoy on a frozen planet learns how much he has been assuming."),
  b("OL2163649W", "The Hitchhiker's Guide to the Galaxy", "Douglas Adams", 14612687, 1979, 216, 4.5, 189, ["Science Fiction", "Humor"], "L5 A3:5:51 P1.SF.ADAMS P3.SF.ADAMS", "Earth is demolished on a Thursday, and Arthur Dent was having a bad day already."),
  b("OL453936W", "Good Omens", "Terry Pratchett", 14649235, 1990, 400, 4.4, 92, ["Fantasy", "Humor"], "L-6 A1:12:32 PT.FIC.PRATCHETT", "An angel and a demon like Earth too much to let the world end on schedule."),
  b("OL5819456W", "The Book Thief", "Markus Zusak", 15268526, 2005, 558, 4.2, 154, ["Moving", "Historical"], "L2 A2:13:56 P4.YA.ZUSAK", "A girl in wartime Germany steals books and shares them in a basement."),
  b("OL59038W", "Never Let Me Go", "Kazuo Ishiguro", null, 2005, 319, 3.8, 81, ["Sad", "Literary"], "L1 A1:9:45 P1.FIC.ISHIGURO", "Three friends look back on a boarding school that never explained itself."),
  b("OL50548W", "Beloved", "Toni Morrison", 15169563, 1987, 321, 3.9, 75, ["Literary", "Emotional"], "L3 A1:12:03 P2.FIC.MORRISON", "A woman who escaped slavery is visited by someone who knows her past."),
  b("OL891786W", "Things Fall Apart", "Chinua Achebe", 14553587, 1958, 192, 3.9, 106, ["Literary", "Classics"], "L2 A1:6:24 P1.FIC.ACHEBE", "A proud man in an Igbo village watches his world change around him."),
  b("OL35616W", "Kindred", "Octavia E. Butler", 6730914, 1979, 287, 4.4, 53, ["Science Fiction", "Dark", "Thought-provoking"], "L-4 A2:10:55 C1 P3.SF.BUTLER", "A writer in 1976 keeps being pulled back to a plantation her family came from.", { holds: 51 }),
  b("OL17762217W", "Pachinko", "Min Jin Lee", 15669206, 2017, 560, 4.0, 26, ["Historical", "Moving"], "L1 A-10 P1.FIC.LEE", "Four generations of a Korean family build a life in Japan."),
  b("OL17075811W", "Sapiens", "Yuval Noah Harari", 9137127, 2011, 456, 4.2, 223, ["History", "Educational"], "L-14 A3:15:17 P1.909.HARARI", "How one ordinary kind of ape ended up running the place.", { holds: 120 }),
  b("OL13850788W", "The Immortal Life of Henrietta Lacks", "Rebecca Skloot", 12571825, 2009, 382, 4.3, 52, ["Biography", "Educational"], "L2 A1:12:30 P2.616.SKLOOT", "The woman behind the cells that changed medicine, and the family nobody asked."),
  b("OL16484595W", "Quiet", "Susan Cain", 15777896, 2012, 368, 4.1, 100, ["Psychology", "Nonfiction"], "L1 A2:10:39 PT.155.CAIN", "What introverts are good at, and why the room keeps missing it."),
  b("OL16793865W", "A Man Called Ove", "Fredrik Backman", 7437001, 2012, 347, 4.3, 74, ["Feel-good", "Moving"], "C2 A1:9:09 P1.FIC.BACKMAN", "A grumpy widower's plans are ruined by friendly neighbors and a cat.", { also: "En man som heter Ove" }),
  // Reading now
  b("OL18012166W", "Circe", "Madeline Miller", 15176841, 2018, 404, 4.2, 123, ["Fantasy", "Mythology"], "L2 A1:12:08", "The witch from the Odyssey finally tells her side.", { status: "reading", progress: 212, due: 3 }),
  // Finished
  b("OL17202418W", "Station Eleven", "Emily St. John Mandel", 9344785, 2014, 352, 4.1, 92, ["Science Fiction", "Literary"], "L1", "A traveling theater troupe performs Shakespeare after the end of the world.", { status: "finished", done: 9, rating: 4.5, worthy: true }),
  b("OL27482W", "The Hobbit", "J.R.R. Tolkien", 9261044, 1937, 310, 4.3, 521, ["Fantasy", "Classics"], "L3", "A homebody is talked into a long walk with thirteen dwarves.", { status: "finished", done: 30, rating: 5, owned: true, review: "Read it for the riddles." }),
  b("OL66554W", "Pride and Prejudice", "Jane Austen", 15095637, 1813, 352, 4.2, 437, ["Romance", "Classics"], "F1342", "Two people are wrong about each other at several parties.", { status: "finished", done: 44, rating: 5, owned: true }),
  b("OL16819897W", "Braiding Sweetgrass", "Robin Wall Kimmerer", 15778079, 2013, 409, 4.6, 16, ["Nature", "Educational"], "L1", "A botanist on what plants teach, in the lab and at home.", { status: "finished", done: 61, rating: 4.75, owned: true }),
  b("OL1095427W", "Jane Eyre", "Charlotte Brontë", 12752089, 1847, 484, 4.1, 198, ["Gothic", "Romance", "Classics"], "F1260", "A governess takes a job in a house with a locked floor.", { status: "finished", done: 80, rating: 4, owned: true }),
  b("OL18139176W", "Educated", "Tara Westover", 15216613, 2018, 384, 4.5, 24, ["Biography", "Moving"], "L2", "A girl raised off the grid teaches herself into a university.", { status: "finished", done: 102, rating: 4.25 }),
  // On the shelf at home, not read yet
  b("OL893414W", "Dune", "Frank Herbert", 15777756, 1965, 605, 4.3, 480, ["Science Fiction"], "L-7", "A desert planet, a rare spice and a family sent into a trap.", { owned: true }),
  b("OL26443093W", "Babel", "R. F. Kuang", 14565212, 2022, 577, 4.0, 35, ["Fantasy", "Dark"], "L-16", "Translators at Oxford power an empire, and some of them start to mind.", { owned: true }),
];
// Not on the list, but they turn up in search
export const CATALOG = [
  b("OL29983W", "Little Women", "Louisa May Alcott", 15007218, 1868, 416, 4.1, 130, ["Classics"], "F514 L2 A1:18:41 P1.FIC.ALCOTT", "Four sisters grow up with little money and strong opinions."),
  b("OL1168083W", "1984", "George Orwell", 15256044, 1949, 314, 4.3, 491, ["Classics", "Dark"], "L-11 A2:11:22 P2.FIC.ORWELL", "A clerk whose job is rewriting the past starts keeping a diary.", { also: "Nineteen Eighty-Four" }),
  b("OL468431W", "The Great Gatsby", "F. Scott Fitzgerald", 14635758, 1925, 187, 4.0, 283, ["Classics"], "F64317 A3:4:49 P1.FIC.FITZGERALD", "A man throws enormous parties for one guest."),
  b("OL69612W", "The Secret Garden", "Frances Hodgson Burnett", 15113300, 1911, 256, 4.0, 111, ["Classics", "Heartwarming"], "F113 A1:8:28 P4.JFIC.BURNETT", "A lonely girl finds a locked garden and the key to it."),
  b("OL24034W", "Treasure Island", "Robert Louis Stevenson", 12819479, 1883, 250, 3.8, 113, ["Classics"], "F120 P1.FIC.STEVENSON", "A boy, a map and a cook who is not just a cook."),
  b("OL17091839W", "The Martian", "Andy Weir", 11447888, 2011, 407, 4.4, 356, ["Science Fiction", "Humor"], "L2 A1:10:53 P3.SF.WEIR", "An astronaut left on Mars does the math and plants potatoes."),
  b("OL20883297W", "Klara and the Sun", "Kazuo Ishiguro", 14689820, 2021, 330, 3.8, 52, ["Literary"], "L1 A-5 P1.FIC.ISHIGURO", "An artificial friend watches the people who bought her."),
  b("OL16509148W", "The Song of Achilles", "Madeline Miller", 14817448, 2011, 385, 4.3, 143, ["Romance", "Moving"], "L-25 A1:11:15 P1.FIC.MILLER", "The Trojan War, told by the person who loved Achilles most."),
  b("OL59798W", "A Wizard of Earthsea", "Ursula K. Le Guin", 15255407, 1968, 205, 4.0, 124, ["Fantasy"], "L1 P1.FIC.LEGUIN", "A gifted boy lets something loose and has to go and find it."),
  b("OL16239762W", "Gone Girl", "Gillian Flynn", 15266431, 2011, 475, 3.8, 83, ["Thriller"], "L4 A2:19:11 P2.FIC.FLYNN", "A wife disappears and both sides of the story have holes."),
  b("OL77746W", "Anne of Green Gables", "Lucy Maud Montgomery", 14640349, 1908, 310, 4.4, 118, ["Classics", "Heartwarming"], "F45 A2:10:22 P4.JFIC.MONTGOMERY", "An orphan with a large vocabulary is sent to the wrong farm."),
  b("OL15992072W", "Thinking, Fast and Slow", "Daniel Kahneman", 15129456, 2011, 528, 4.1, 253, ["Psychology"], "L-8 A1:20:02 P1.153.KAHNEMAN", "The two ways your mind decides things, and how each one gets fooled."),
];
