# Everything we found

One list of all programs, sites and ideas found for Deckbeard. If a part of the app turns out slow, wrong or not good enough, start here: the other options are already listed.

Almost everything here was only read about, not tried. Where something was tried or checked, it says so.

| Mark | Meaning |
|---|---|
| ⭐ | Our choice, or the first one to try |
| 🔁 | Backup: the next one to try |
| 👀 | New or unfinished, look again later |
| 💡 | Ideas only: no open code, or no permission to copy it |
| ⛔ | Don't use, with the reason |

**How to use this list**
1. Something doesn't work well? Go to its part below and try the next 🔁.
2. Look at the 👀 ones again, they may have grown up.
3. Nothing good left? Check "What we searched for" at the bottom, and search wider than that.
4. Write down here what was tried and how it went, so nobody does it twice.

**Parts:** [Apps to build on](#apps-to-build-on) · [Recognizing cards](#recognizing-cards) · [Card data and prices](#card-data-and-prices) · [Storage, labels and boxes](#storage-labels-and-boxes) · [Playing by the rules and test matches](#playing-by-the-rules-and-test-matches) · [Playing with friends](#playing-with-friends) · [Building and checking decks](#building-and-checking-decks) · [Claude](#claude) · [Shops and buying](#shops-and-buying) · [Files from other apps](#files-from-other-apps) · [Running it](#running-it) · [Tried or checked](#tried-or-checked) · [What we searched for](#what-we-searched-for)

## Apps to build on
| | Name | What it is good for | License |
|---|---|---|---|
| ⭐ | [Deck Lotus](https://github.com/madeofpendletonwool/deck-lotus) | Chosen to build on. Logins, decks, collection, boxes and binders, test matches, themes, connection for Claude. Take out: its name and logo, mana symbols, EDHREC, its Android app | MIT |
| 🔁 | [Bindarr](https://github.com/thenotoriousJeremy/bindarr) | Binders down to page and pocket, boxes by row, trades, phone scanning | MIT |
| 🔁 | [ManaVault](https://github.com/cfbender/manavault) | Sorts cards into places by your own rules, with a preview. Hands-free scanning. No separate logins seen | MPL-2.0 |
| 🔁 | [PakTrak](https://github.com/Addison16/PakTrak) | Scans a binder page or a stack, works offline, Unraid guide | AGPL-3.0 |
| 🔁 | [OpenMTG](https://github.com/DredBaron/OpenMTG) | Logins, decks, trades, lent cards, locations | AGPL-3.0 |
| 🔁 | [MTG Collection](https://github.com/Nathaniel-Roberts/mtg-collection) | Scanning with picture and small print, daily prices, connection for Claude | AGPL-3.0 |
| 🔁 | [MTG Library](https://github.com/daveSoupy/MTG-Card-Library) | Warns when two decks want the same card, pick list per box. One user | MIT |
| 🔁 | [Scrybox](https://github.com/Brenttime/scrybox) | Magic-only version of Bindarr, without storage places | MIT |
| 💡 | [Stacks](https://github.com/shanedo2/stacks) | One shared view of a group's cards, ask a friend for a card | none found |
| 💡 | [ManaArchive](https://www.manaarchive.com), [Mythic Tools](https://mythic.tools), [Spellstash](https://spellstash.com) | Closed apps that remember where a card is | closed |

## Recognizing cards
If scanning is slow or gets too many cards wrong, this is the part to read.

| | Name | How it works | License |
|---|---|---|---|
| ⭐ | [Oracle](https://github.com/cfbender/oracle) | By picture, in the browser. One version for a webcam above a table, one for single cards. Knows over 52,000 pictures. Notes say about 0.1 second per click on a desktop PC | MPL-2.0 |
| 🔁 | [CollectorVision](https://github.com/HanClinto/CollectorVision) | By picture, also in a phone browser. Finds the corners of the card and straightens it | AGPL-3.0 |
| 🔁 | [MTG Collection](https://github.com/Nathaniel-Roberts/mtg-collection) | CollectorVision first, then reads the small print for the exact version. Runs on the server, about half a second per card | AGPL-3.0 |
| 🔁 | [mtg-scanner](https://github.com/peterdc201/mtg-scanner) | By picture with a webcam, a Windows program. Combines several frames and adds sure matches by itself | GPL-3.0 |
| 🔁 | [SortR](https://github.com/OutMyFocus/SortR) | Finds the exact version and says if it is foil, in its own sorting machine with fixed light. Claims 546 of 547 cards read | MIT |
| 💡 | [MTGCards](https://github.com/mrnickel/MTGCards) | Reads set code and card number in the phone browser | none found |
| 💡 | [MTG-Card-Reader](https://github.com/TrifectaIII/MTG-Card-Reader) | Older webcam reader for one chosen set, last changed 2019 | none found |
| 💡 | [Convoke](https://convoke.games/en) | Click a card in the webcam picture | closed |

**Things to try before switching to another one**
- Better light from the side, a 1080p camera, straight above, focus locked.
- Look in the player's own deck first, or only in the set being scanned.
- Combine several frames of the same card.
- Read the small print for the exact version, and ask when unsure.
- Run it on the server instead of in the browser, or the other way around.
- Measure it: the same pile of cards with every option, counting the mistakes and the time.

## Card data and prices
| | Name | What it gives | May we use it? |
|---|---|---|---|
| ⭐ | [Scryfall](https://scryfall.com/docs/api) | All cards, versions, pictures, daily prices, and [what a card does](https://scryfall.com/docs/api/tags) | Yes, with their [rules](https://scryfall.com/docs/api/rate-limits) |
| 🔁 | [MTGJSON](https://mtgjson.com) | Card data as files, and [ready-made decks](https://mtgjson.com/api/v5/DeckList.json) | Yes, free |
| ⭐ | [Jumpstart packs in MTGJSON](https://mtgjson.com/api/v5/DeckList.json) | 570 themed packs, 2020 to 2026. Loaded and counted: the first set is complete, 46 themes in 121 versions of 20 cards | Yes, free |
| 🔁 | [Wizards' Jumpstart lists](https://magic.wizards.com/en/news/feature/jumpstart-decklists-2020-06-18) | The official lists of the first set, to check against | To read and link |
| ⭐ | [Cardmarket price file](https://insight.cardmarket.com/en/Articles/scryfall-x-cardmarket) | Daily prices for Europe, [also for boosters, sleeves and other supplies](https://news.cardmarket.com/en/FoW/adding-non-singles-and-accessories-to-the-price-guide) | They say anyone may use the file in their app. Their [terms](https://help.cardmarket.com/en/general-terms-and-conditions) ask for a written agreement to show prices on other sites, in the part about their API. Gettic decided on 1 January to use the file. The file itself was not opened yet |
| 👀 | [TCGCSV](https://tcgcsv.com/docs) | US prices from TCGplayer, also for sealed boxes | At most once a day, and TCGplayer's own rules apply. Bindarr users report being blocked |
| 👀 | [Keyrune](https://github.com/andrewgioia/keyrune) | Set symbols as a font | The symbols belong to Wizards, check first |

**Hardware**
- 👀 [3D-printed card feeder](https://hackaday.com/2025/03/26/3d-printed-scanner-automates-deck-management-for-trading-card-gamers): pulls cards past your phone one by one, with a motor and a ring light. Readers guessed about $110 in parts, and one says the design files cost money. No license found.

**Known problem:** Deck Lotus users saw [the same card counted again and again in poor light](https://github.com/madeofpendletonwool/deck-lotus/issues/75). Ours should wait until the card has left the picture.

## Storage, labels and boxes
No app was found that works out the whole storage setup for you. That part we make ourselves.

| | Name | What it is good for | License |
|---|---|---|---|
| ⭐ | [ManaVault](https://github.com/cfbender/manavault) | Sorting by your own rules, with a preview | MPL-2.0 |
| ⭐ | [Manafolio](https://github.com/batman-2099/manafolio) | Made from Bindarr. Reserves real copies for decks, box check-up ("Take Stock"), two-sided tokens, labels with codes | MIT |
| 🔁 | [boxes.py](https://github.com/florianfesti/boxes) | Files for laser-cut boxes, for people without a 3D printer | GPL-3.0 |
| ⭐ | [mtg-labels](https://github.com/gofrolist/mtg-labels) | Sheets of labels for sets, colors, card types, rarity and letters | MIT |
| ⭐ | [deck-box by j0nas](https://github.com/j0nas/deck-box) | Adjustable 3D deck box for about 200 sleeved cards | MIT |
| 🔁 | [Set label generator](https://github.com/davidfischer/mtg-printable-set-label-generator) | Labels per set | MIT |
| 🔁 | [MTG-Tag-Gen](https://github.com/TheToddLuci0/MTG-Tag-Gen) | Labels for shop-bought dividers | MIT |
| 🔁 | [DeckPuller](https://github.com/tahuffman1s/Deckpuller) | Tick off cards while you collect a deck from your boxes | MIT |
| 👀 | [SortR](https://github.com/OutMyFocus/SortR) | Sorting a big pile in rounds, and a 3D-printed sorting machine | MIT |
| 👀 | Adjustable boxes: [Expandable storage](https://www.printables.com/model/204052-parametric-expandable-card-storage-system), [Modular deck box](https://www.printables.com/model/1452865-mtg-modular-deck-box-system), [Deck box](https://makerworld.com/en/models/2369919-customizable-deck-box-scad), [Card box](https://makerworld.com/en/models/2216205-parametric-card-box), [Sliding top box](https://makerworld.com/en/models/2164143-parametric-sliding-top-box) | Ready designs to adjust | Check each license first |
| 👀 | [cq-gridfinity](https://github.com/michaelgale/cq-gridfinity) | Code for making boxes in fixed sizes | MIT |
| 💡 | ["No sorting" article](https://blog.cardcastle.co/if-amazon-ran-a-tcg-singles-business-part-2/) | Put a card where there is room and remember the spot | article |
| 💡 | [TCG Foundry dividers](https://tools.tcgfoundry.com/divider) | Dividers from a ManaBox list | all rights reserved |
| 💡 | [Filamora](https://designer.filamora.com/designer/card-drawer) | Print a small fit test before the big print | files may not be shared |

## Playing by the rules and test matches
| | Name | What it is good for | License |
|---|---|---|---|
| 💡 | [mtg-rules](https://github.com/msmorgan/mtg-rules) | The exact text of the official rules. Maybe for 0.22.0, not looked at closely yet | MIT |
| ⭐ | [Forge](https://github.com/Card-Forge/forge) | Careful test matches, also Commander. [Notes on its computer player](https://github.com/Card-Forge/forge/blob/master/docs/AI.md) | GPL-3.0 |
| ⭐ | [phase](https://github.com/phase-rs/phase) | Playing in the browser, alone or with friends. Deck Lotus already works with it | Apache-2.0 |
| 🔁 | [HexDek](https://github.com/hexdek-labs/HexDek) | Thousands of quick Commander games. Many [known mistakes](https://github.com/hexdek-labs/HexDek/blob/main/docs/TODO.md), so only as a first round | MIT |
| 🔁 | [XMage](https://github.com/magefree/mage) | Full rules, computer player, online play | MIT |
| 👀 | [Playmat](https://github.com/arcanite24/playmat) | Play on XMage in the browser, against the computer or friends, from your own server. In Unraid's Apps tab. Found on 1 January, not tried | MIT |
| 👀 | [SA-engine](https://github.com/smallchao/SA-engine) | Very fast, says it has 99.1% of Commander cards. No computer player | MIT |
| 👀 | [convoke-engine](https://github.com/poitch/convoke-engine) | XMage's cards without Java. Brand new | Apache-2.0 |
| 🔁 | [Argentum](https://github.com/wingedsheep/argentum-engine) | Second opinion next to Forge. Needs a small program from us for Commander test matches. [How it was made](https://wingedsheep.com/blog/building-argentum-a-magic-the-gathering-rules-engine/) | MIT |
| 👀 | [mage-bench](https://github.com/GregorStocks/mage-bench) | Lets Claude play whole games | to be checked |
| 💡 | [Magic Untold](https://magic-untold.com/) | Free story games against the computer, in the browser. Lessons for beginners, a map of matches, rewards. Its computer player is partly made from Forge | GPL-3.0 for the code, sent by the maker on request. Not the pictures, sound or stories |
| 💡 | [NeoForge](https://github.com/AdrianLopez98/NeoForge) | A nicer look on top of Forge | GPL-3.0 |
| 👀 | [Manabrew](https://github.com/witchesofthehill/manabrew) | Forge in the browser, with a server to run yourself. Calls itself pre-release | AGPL-3.0, Forge part GPL-3.0 (from its own text, GitHub shows no clear license) |

**Running and reading test matches**
| | Name | What to learn from it | License |
|---|---|---|---|
| ⭐ | [commander-builder](https://github.com/LlamaAdam/commander-builder) | Claude suggests a swap, Forge tests it, only real improvements stay | MIT |
| 🔁 | [MTG Commander Lab](https://github.com/ZopeDaPope/MTG-Commander-Test) | Uses your own cards, shows how sure a win rate is | MIT |
| 🔁 | [Commander Bench](https://github.com/Doomslair/commander-bench) | Which cards the computer really used, games can be repeated | GPL-3.0 |
| 💡 | [Magic Gauntlet](https://hamy.xyz/blog/2026-12_mtg-commander-magic-gauntlet) | 20,000 Forge games in about 41.5 hours | code not released |
| 💡 | [Proliferate](https://github.com/ZBelohlavek/Proliferate) | Teaches the computer to play your deck more like you | none found |
| 🔁 | [Proliferate](https://github.com/cmiles7888/Proliferate) by cmiles7888 (another program with the same name) | Windows program around Forge: hundreds of test games, up to 6 players, stops hopeless games early | GPL-3.0 |

## Playing with friends
| | Name | What it is good for | License |
|---|---|---|---|
| ⭐ | [The Gathering](https://github.com/cfbender/the-gathering) | Webcam table, digital board at the same table, life counter, scores | MPL-2.0 |
| ⭐ | [phase](https://github.com/phase-rs/phase) | Digital cards with the rules built in | Apache-2.0 |
| ⭐ | [Argentum](https://github.com/wingedsheep/argentum-engine) | Digital cards with the rules built in, 2 to 6 players, Commander, invite links. Try it against phase | MIT |
| 🔁 | [Svey](https://github.com/Holytrashbag/svey) | One phone keeps score for the whole table | MIT |
| 🔁 | [OneTwo](https://github.com/ndleyton/OneTwo) | Life counter, who goes first, dice, clock. Android | MIT |
| 🔁 | [SpellBot](https://github.com/lexicalunit/spellbot) | Discord bot that gets people together for a game | MIT |
| 🔁 | [Myth Forge](https://github.com/onemorethan0/mythforgemtg) | Checks if the decks in a group are a good match | MIT |
| 💡 | [Convoke](https://convoke.games/en) | Webcam and digital at one table, phone as camera, Horde, guilds. Its terms forbid bots and copying how it works | closed |
| 👀 | [hexproof](https://github.com/ClayStan404/hexproof) | Online table without rules, with draft and tournaments. Page not read yet | GPL-3.0 |
| 👀 | [Draftmancer](https://github.com/Senryoku/Draftmancer) | Drafting with friends online, for later. Page not read yet | MIT |
| 👀 | [Planechase](https://github.com/Ionaru/planechase) | Planechase cards on a shared screen. Page not read yet | MIT |
| 👀 | [Eternities Map](https://github.com/usulrasolas/PCEternitiesMap) | The map way of playing Planechase. Page not read yet | GPL-3.0 |
| 💡 | [SpellTable](https://spelltable.wizards.com/) | The webcam table from Wizards, 4 players | closed |
| 💡 | [Playgroup](https://playgroup.gg/playgroup-live) | Play in the browser, scores and leagues per group | closed |
| 💡 | [TableCommander](https://tablecommander.com) | Free table in the browser, guests can join | closed |
| 💡 | [EDHPlay](https://discord.com/servers/edhplay-1399027952720678934) | Games in the browser with up to 6 players, works with Discord. Only its Discord page was seen | not checked |
| 💡 | [Cockatrice](https://github.com/Cockatrice/Cockatrice) | Online table where players follow the rules themselves | GPL-2.0, check before using code |

## Building and checking decks
| | Name | What it is good for | License or terms |
|---|---|---|---|
| ⭐ | [Commander deck skills](https://github.com/philiptyler/mtg-commander-deck-claude-skills) | Review a deck, weakest cards, combos, upgrades, lands, effect of a swap. In use for planning | MIT |
| ⭐ | [Commander Spellbook](https://spacecowmedia.github.io/commander-spellbook-backend/api.html) | Card combos and a guess of the bracket | Yes, with credit. About 80 requests a minute |
| 🔁 | [Hundredfoldz](https://www.hundredfoldz.app) ([code](https://github.com/M-Sahin/hundredfoldz)) | Live counts while building, opening-hand test, bracket checker | MIT |
| 💡 | [Moxfield](https://github.com/moxfield/moxfield-public/wiki/Features) | The most complete example of a deck builder: packages, tags, maybe list, practice table, a mark on cards you own. Its site refuses automatic reading, so don't read it with a program | closed |
| 🔁 | [Commander Forge](https://github.com/Egecan33/mtg-commander-deck-builder) | Scores each card for your commander and explains it | MIT |
| 🔁 | [Archidekt](https://archidekt.com/forum/thread/40353) | Decks made by players, as opponents | Reading is open, link back |
| 🔁 | [TopDeck.gg](https://topdeck.gg/api/docs) | Tournament decks | Free key, with a link |
| 👀 | [EDHTop16](https://edhtop16.com/about) | Top tournament Commander decks | Terms not found |
| 👀 | Moxfield | Decks made by players | Only with permission |
| 💡 | [EDHcheck](https://edhcheck.com) | Found by Gettic. A check of a Commander deck: the bracket and the cards that decide it, a power score, combos, and whether the decks around a table fit together. Ideas only | closed |
| 💡 | [Foilwick](https://foilwick.com) | 3D practice table, save and share a practice game | closed |
| 💡 | [Thoughtseize](https://github.com/resumex/thoughtseize) | Improve a deck in a fixed order | none found |
| 💡 | [magic_decks](https://github.com/anchapin/magic_decks) | Numbered versions of a deck. [Asked for permission](https://github.com/anchapin/magic_decks/issues/1) | not clear |
| 💡 | [Playgroup research](https://playgroup.gg/research) | Results of over 890,000 real Commander games, such as how strong each ready-made deck is | No rules for reuse found. Link only |
| ⛔ | [EDHREC](https://edhrec.com/terms) | Which cards people play | Terms forbid automatic requests. Link only |

## Claude
| | Name | What it is good for | License |
|---|---|---|---|
| ⭐ | [mtg-master](https://github.com/M-Sahin/mtg-master) | Deck building and rules. In use for planning | MIT |
| ⭐ | [frontend-design](https://github.com/anthropics/skills/tree/main/skills/frontend-design) | A nice, modern look. In use for planning | Apache-2.0 |
| ⭐ | [mtg-skills](https://github.com/dan-blanchard/mtg-skills) by dan-blanchard, also shown as [deck-wizard](https://www.skillsdirectory.com/skills/dan-blanchard-deck-wizard) | Exact rules answers, a guide for playing a deck, printing proxies, and a debate about every swap. We use our own trimmed copy for planning. The original needs about 700 MB, ours 32 MB | 0BSD |
| 🔁 | [Biblioplex](https://github.com/dgspai/biblioplex) | Collection and decks with 79 tools for Claude. So many take up a lot of Claude's reading space: ours should have far fewer. Also a buying list across all decks | MIT |
| 👀 | [mtg-jumpstarts](https://github.com/teoucsb82/mtg-jumpstarts) | Gives Claude the Jumpstart deck lists, with prices. Fills a gap. Only its description was read | GPL-3.0 |
| 👀 | [mind-the-99](https://github.com/Baalinor0/mind-the-99) | Commander skills and a connection, brand new. Only its description was read | MIT |
| 👀 | [Leviathan skill](https://github.com/zoziapps/leviathan-agent-skill) | Builds decks from cards you own. Only its description was read | MIT |
| 👀 | [mtg-panel-skill](https://github.com/GrooGruxKing27/mtg-panel-skill) | Several "experts" discuss your deck. Only its description was read | MIT |
| 👀 | [spellcache](https://github.com/spellcache/spellcache) | A collection on your own server. Only its description was read | MIT |
| 🔁 | [I Want My MTG connection](https://github.com/matthewdtowles/iwantmymtg-mcp) | Claude manages a collection and decks, and sees what shops pay for cards. Example for our own connection | MIT |
| 💡 | [Tomebound](https://tomebound.app/blog/best-mtg-collection-app-for-ai) | Claude knows where each card is and if a deck uses it. Preview and undo for changes | closed |
| 💡 | [CascadeMTG](https://cascademtg.com) | Collection app for phone and PC that Claude can connect to. Only read about | not checked |
| 💡 | [Deckbox](https://deckbox.org) | Collection and trading, Claude connection for paying members since December 2026. Only read about | not checked |
| 💡 | [The Vault](https://mtgvault.cards) | Collection app where you mostly talk to the assistant. Only read about | not checked |
| 🔁 | [oil-ui](https://github.com/oil-oil/oil-ui) | Compare different looks side by side | MIT |
| 🔁 | [mtg-mcp](https://github.com/nathanmartins/mtg-mcp) | Card data, rules and combos for Claude. Also reads EDHREC and Moxfield: leave that out | MIT |
| 💡 | [Scryfall MCP Server](https://github.com/JoeMoCode/Scryfall-MCP) by JoeMoCode, from [MCP Market](https://mcpmarket.com/server/scryfall-2) | Lets Claude look up cards, prices, pictures and sets on Scryfall, and remembers cards it already looked up. Last changed October 2025. Our deck skills already do the look-ups | MIT |
| 🔁 | [scryfall-mcp](https://github.com/bmurdock/scryfall-mcp) by bmurdock | The same and more: exact rules look-up from its own copy of the rules, cheaper alternatives for a card, lands advice | MIT |
| 💡 | [mtg-mcp](https://github.com/ericraio/mtg-mcp) by ericraio, from [MCP Servers](https://mcpservers.org/servers/ericraio/mtg-mcp) | Claude draws hands from your deck and helps you practice keeping a hand or not. Also looks up rules. Made for Mac, last changed June 2025. Has an EDHREC part | no real license, only "for educational and development purposes": ideas only |
| 🔁 | [Urza](https://github.com/dreliq9/urza) | Suggestions from cards you own, and how well cards work together | MIT |
| 💡 | [Savecraft](https://savecraft.gg/magic) | A game companion for 14 games, also Magic. Commander deck review, one cut at a time, and it remembers your decks between chats. Free to try, then $10 a month | closed |
| 🔁 | [Savecraft, old code](https://github.com/joshsymonds/savecraft.gg) | The whole project as it was in July 2026, with its Magic tools for Claude: rules search, deck review, lands check, combos, ready-made decks. No longer updated. Leave out the parts that use EDHREC | Apache-2.0 |
| 👀 | [Savecraft PC program](https://github.com/joshsymonds/savecraft-client) | Only the part that runs on a PC. Reads MTG Arena's log: decks and matches, not the cards you own. Could help if we add Arena later, and as an example of an installer and updater for our desktop program. Sends what it reads to their service, so never install it as it is | Apache-2.0 |
| 👀 | [mtg-brain](https://github.com/brunocmattos/mtg-brain) | Search cards and rules by meaning. In Portuguese | MIT |
| 💡 | [deckbuilder-rag](https://github.com/Rgaliant/deckbuilder-rag) | You describe a Commander deck in a chat, and Claude builds it from real cards that fit. Best idea: search cards by meaning on your own server. Its bracket check is too simple and outdated, and filtering by your own cards isn't finished. Don't type a Claude key into its demo site: in the code, the key goes through the maker's server, although the page says it doesn't. Last changed June 2026 | Its text says MIT, but there is no license file: ideas only |
| 💡 | [mtg-rules-judge](https://github.com/simonboudreault/mtg-rules-judge) | Rules answers with the exact rule quoted | none found |
| ⭐ | [claude-mtg-skills](https://github.com/guuse/claude-mtg-skills) by guuse, also shown as "Commander deck builder" on [MCP Market](https://mcpmarket.com/tools/skills/commander-deck-builder-mtg) | Builds, upgrades, rates and explains Commander decks. We use our own trimmed copy for planning. Don't install the original: one part reads the memory of the running MTG Arena game, which antivirus programs may flag, and it reads EDHREC and Moxfield automatically | MIT |
| ⛔ | claude-skills by mattshoe | | Fetches new code at every use and can turn off permission questions |

### Other AIs, and free ones
Looked up on 1 January 2027, from the makers' own pages unless it says otherwise. Nothing tried. This changes often, so check again before building.

**AI apps that can connect to your own server (MCP)**
| | Name | What we found | Needs |
|---|---|---|---|
| ⭐ | [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) | Every plan, also free (one connection). Can look and change | A public https address on port 443 |
| 🔁 | [ChatGPT](https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt-beta) | Business and Enterprise/Edu plans, on the web. Other sites disagree about Plus and Pro | A public https address, or their tunnel |
| 🔁 | [Open WebUI](https://docs.openwebui.com/features/tools/mcp) | A chat page on your own server, also with AIs at home. The owner adds the connection | Works inside the home network |
| 🔁 | [LM Studio](https://lmstudio.ai/docs/app/mcp) | A PC program that runs AIs at home | Not stated |
| 👀 | Gemini, Grok, Mistral (now Vibe) | Other sites say it is possible on some plans. We found no clear answer on their own pages | Unknown |

**Free AI at home**
| | Name | What we found |
|---|---|---|
| ⭐ | [Ollama](https://docs.ollama.com/api/openai-compatibility) | Runs AIs on your own server or PC, and can use tools. [No login](https://docs.ollama.com/api/authentication), so never open it to the internet. [Short memory](https://docs.ollama.com/context-length) unless you raise it |
| ⭐ | [Qwen 3.5](https://ollama.com/library/qwen3.5) | Can use tools. The 4b is a download of 3.3 to 4 GB, the 9b 6.6 to 7.6 GB. License not checked |
| 🔁 | [gpt-oss 20b](https://ollama.com/library/gpt-oss) | Can use tools. 14 GB, so for a card with 16 GB or more. Apache-2.0 |
| 👀 | [Ollama for Intel cards](https://ca.unraid.net/apps/ollama-intel-gpu-02d26nm02fbw46) | In Unraid's Apps tab. The link we had to the normal Ollama app there no longer works, so look it up again |
| 💡 | [Unraid's own advice](https://unraid.net/use-cases/local-ai) | 8 GB of graphics memory is the least, 12 GB is a good choice |

**Online, with a key**
| | Name | Free? | What happens with your text |
|---|---|---|---|
| ⭐ | Claude | We didn't find a free part | Not looked up. Use Claude's own way of asking: the [OpenAI-style one](https://platform.claude.com/docs/en/api/openai-sdk) is meant for testing |
| 🔁 | [OpenRouter](https://openrouter.ai/docs/api/reference/limits) | 50 questions a day on free models, 1,000 after buying 10 credits | Depends on who runs the model. You can block the ones that train on it |
| 👀 | [Groq](https://console.groq.com/docs/your-data) | Free limits not confirmed | Its contract says no training. Kept in the US |
| ⛔ | [Gemini's free part](https://aistudio.google.com/docs/terms) | Not for us: in Europe an app may only offer the paid part | Outside Europe, free use helps to train it |
| ⛔ | [Mistral's free part](https://docs.mistral.ai/admin/billing-usage/usage-limits) | No free use for apps | Not checked |

**How good are they at Magic rules?** Small tests by single people, so only a hint.
- [MTG Bench](https://news.lavx.hu/article/mtg-bench-a-magic-the-gathering-benchmark-that-punishes-trigger-happy-tool-calling), June 2026: big online AIs play turns without help. Scores from 13 to 95 out of 100, and one of the AIs was also the judge.
- [graphrag-mtg-rules](https://github.com/brunoramosmartins/graphrag-mtg-rules) (MIT): 57 rules questions, with the rules looked up. About 60 to 65% right.
- [mtg-judge](https://github.com/D-Couch/mtg-judge) (no license found): an AI at home that needs a big graphics card (27b), with the rules looked up. 29 of 32 new questions right, by the maker's own count.
- Nobody measured the small ones that fit a normal graphics card. We have to do that ourselves.

## Shops and buying
Nothing here is tried. Our app should never buy by itself.

| | Name | What it is good for | License or limits |
|---|---|---|---|
| ⭐ | [Cardmarket Shopping Wizard](https://help.cardmarket.com/en/ShoppingWizard) | Our app makes a list of missing cards, you put it in a Wants list, and Cardmarket looks for a good price across sellers | The exact text format still has to be tested. Their API is [closed to new users](https://help.cardmarket.com/en/cardmarket-api) |
| 🔁 | [CardTrader](https://www.cardtrader.com/en/docs/api/full/how-to-buy) | In Europe. An app can search and fill a cart | Needs a key, not clear who can get one |
| 👀 | [Mana Pool](https://docs.manapool.com/) | For the US. Deck Lotus already links to it | Its rules could not be read yet |
| 🔁 | [mtgwants](https://github.com/Firi0n/mtgwants) | Takes the cards you have off a deck list and makes a Wants list. Page not read yet | MIT |
| 🔁 | [cardmarket-csv-parser](https://github.com/Calatayud-Digital-Solutions/cardmarket-csv-parser) | Reads Cardmarket files. Page not read yet | MIT |
| 💡 | [Binduno](https://github.com/GixCreations/binduno) | Makes Cardmarket Wants lists from what you miss | Forbids commercial use, so ideas only |

## Files from other apps
| | Name | What it is good for | License |
|---|---|---|---|
| ⭐ | [MtgCsvHelper](https://github.com/StepKie/MtgCsvHelper) | Converts card files between ManaBox, Moxfield, Archidekt, Deckbox, Dragon Shield and more | Apache-2.0 |
| ⭐ | ManaBox: [cards](https://manabox.app/guides/collection/import-export/), [decks](https://manabox.app/guides/decks/import-export/) | Files in and out. No automatic link found | guides |
| 🔁 | Deck Lotus | Already loads files from eight apps | MIT |

## Printing and cutting proxies

| | What | Why |
|---|---|---|
| 💡 | [3D-printed corner cutting jigs](https://ibookbinding.com/tools/corner-cutting-jig/corner-cutting-jigs-find) by iBookBinding | Shows how a printed guide holds the paper while a metal blade cuts the round corner. Made for books; the license is not checked |
| 💡 | [Mushroom hole punch, fully printed](https://makerworld.com/en/models/1797912-mushroom-hole-punch-for-notepads-fully-printed), also [for four holes](https://makerworld.com/en/models/3096088-4-hole-mushroom-disc-binding-punch-fully-printed) | Shows that a printed punch without metal can cut paper. The maker reports clean cuts. License not checked |
| 💡 | [3 mm corner punches](https://tabletop-companion-astro.pages.dev/mtg/proxy/paper-cutters) | The size players use for Magic cards. 2.5 mm is a little closer to some, but costs more |

## Running it
| | Name | What it is good for |
|---|---|---|
| ⭐ | [Wizards' Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy) | The rules our app has to follow: free, "unofficial" note, no logos or mana symbols |
| ⭐ | [Nginx Proxy Manager](https://nginxproxymanager.com) | A secure web address with a free certificate |
| ⭐ | [Cloudflare](https://developers.cloudflare.com/dns/proxy-status/) | The domain, and hiding the home internet address. Webcam video doesn't go through it |
| 🔁 | [Tailscale](https://tailscale.com) | Private network, if a web address turns out too risky |
| ⭐ | [Tauri](https://tauri.app) | The desktop program around the web app |
| 🔁 | [MTG Collector](https://github.com/Exe64/mtg-collector) (AGPL-3.0) | Updates that go back if something breaks, tested backups, logins with a second step, price alerts |
| ⭐ | [rclone](https://github.com/rclone/rclone) (MIT) | Copies the backup to over 100 storage places (Google Drive, OneDrive, Dropbox and many more) and can lock it with a password. Not tried yet |
| ⭐ | [Rules of Unraid's app store](https://ca.unraid.net/submit/help) | What our app needs to get in: public repository, open license, profile file, valid template |

## Tried or checked
| When | What | Result |
|---|---|---|
| 1 January 2027 | mtg-master | Read in full, its three scripts ran fine |
| 1 January 2027 | Commander deck skills | Code read, nothing risky. Scripts ran on a small sample deck |
| 1 January 2027 | Trimmed copy of claude-mtg-skills | Without the Arena part, EDHREC, Moxfield and automatic uploads. Popular Archidekt decks are used instead. All its scripts ran, on a goblin deck and a four-color deck. No whole deck built with it yet |
| 1 January 2027 | Trimmed copy of four skills from mtg-skills | Rules lawyer, strategy guide, proxy printer, deck wizard. Without EDHREC, Arena and shopping. All their programs ran: rules and rulings, proxies and tokens as PDF, practice games, owned cards, old against new deck. No whole guide or debate done with it yet |
| 1 January 2027 | frontend-design | Read, only written guidance |
| 1 January 2027 | Bracket rules in our deck skills | All were older than 14 December 2026. Our copies now have the new rules, and the bracket estimate passed 18 small checks |
| 1 January 2027 | Deck Lotus | License and code files checked, we may use it. Not run yet |
| 1 January 2027 | Thoughtseize and magic_decks | Searched for permission to copy, none found |

## What we searched for
All on 1 January 2027, on GitHub and the web:
- Programs that play Magic by the rules, and computer-against-computer matches
- Apps to run yourself for collections and decks
- Recognizing cards with a phone or webcam
- Storage, sorting, labels, dividers, 3D-printed boxes and sorting machines
- Online Commander tables, life counters and scores for groups
- Skills and connections for Claude, also for design
- Sites with decks, combos, prices and card data, and their terms

**Not searched well yet:** Reddit and forums (what players say about these apps), YouTube, other languages than English, design tools for the look, and laser-cut or wooden boxes.

**Last deep dive**
- Read about only, nothing installed or tried. Reddit, YouTube and Discord gave almost nothing useful.
- What players ask for came from the feedback pages of Moxfield and Archidekt and from requests to other apps. It is in the plan under "What players ask for".
