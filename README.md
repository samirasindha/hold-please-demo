# Hold Please

I kept saving books I wanted to read, then finding out none of my libraries had them. Hold Please checks for me. It goes through my reading list, looks in every library I can borrow from, and picks **one** book I can have right now.

**[Try the demo](https://samirasindha.github.io/hold-please-demo/)**. It uses a sample list and made-up library answers, so it never contacts a real library.

Dewey, an orange pixel cat, runs the front desk.

## What it does

- **Read one tonight** picks an ebook with no wait. **Listen to one now** does the same for audiobooks, and **Take one home** finds a paper copy with its call number.
- You can narrow the pick by genre, by reader ratings, by what works on a Kobo, or to books with an ebook and an audiobook free at the same time.
- **Can I get it?** checks any book in every library at once.
- **My shelf** keeps track of the books I own. It takes a barcode scanner.
- The window behind Dewey follows the real sunrise and sunset, and he naps at night until you ring the bell.

## How it works

It's a Node and Express server, a SQLite database, and a front end in plain HTML, CSS and JavaScript.

There are four different library systems, and each one needs its own lookup:

| System | What it covers | What made it tricky |
|---|---|---|
| Libby (OverDrive) | Ebooks and audiobooks from several library systems | One request can ask many libraries, but each has its own copies and wait times |
| cloudLibrary | Ebooks and audiobooks | Needs a visitor cookie before it answers a search |
| TLC | Paper books at four branches in Waco | Lists CD audiobooks as "Book", so the call number has to be checked too |
| Biblionix | Paper books at a small-town library | Answers in XML with invisible hyphens inside the words |

Each library is checked separately, so one being down never makes a book look unavailable.

| File | Job |
|---|---|
| `libraries.js` | One lookup for each library system |
| `config.js` | Which libraries to check |
| `match.js` | Decides if a catalog result is really the same book |
| `details.js` | Summaries and reader ratings |
| `server.js` | The API, the database and a daily check of the whole list |
| `public/` | The app |
| `demo/` | The sample list, and a stand-in for the server that runs in the browser |

## Things that went wrong

**Book covers kept going missing.** The cover search looked like the problem, and fixing it didn't help. Open Library sends most cover requests on to archive.org, and my own security rule only allowed part of that site. The browser was blocking the pictures.

**The app didn't recognize a book on my own list.** Searching for *I Who Have Never Known Men* found *Moi qui n'ai pas connu les hommes*, because Open Library files a translated book under its original title. The libraries were then being asked for the French one. Now it uses the English edition and matches on either title.

**Real lists are messy.** My list had 598 books, with duplicates, authors written in Arabic, and names spelled several ways (Dostoevsky, Dostoyevsky). Most of `match.js` came from books that failed to match.

## Run it

```bash
npm install
npm start
```

Then open http://localhost:3000. Change `config.js` to your own libraries first. The paper book lookup is written for Waco's catalog, so another library would need its own.

- `npm run check` tries one book in every library
- `npm test` runs the tests, which use saved answers and never contact a library
- `npm run demo` builds the demo into `demo/site`

To use it on a phone, I run it on Render with a Turso database and a passcode. The settings are in `.env.example`.

## Good to know

- The lookups use the libraries' public catalog pages, not official APIs. A redesign can break one, so please keep the checks slow and for personal use.
- It never asks for a library card number.
- I built this with Claude. The idea, the design choices and the testing on my own reading list are mine, and Claude wrote most of the code.
- Book details and covers come from [Open Library](https://openlibrary.org). The fonts, Jersey 15 and Nunito, use the SIL Open Font License.
