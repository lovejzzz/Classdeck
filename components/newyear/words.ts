// What the nine cards say, each in its own voice, once the hand has brought something about on them (finish-did, from
// LiveFinish). The first of each list is said first, the rest in any order, and none again until all have been.
type Lines = Record<string, string[]>;
const WORDS: Record<string, Lines> = {
  "c-geode": { glow: ["Who woke me up?", "Five more million years…", "Oh! So that’s what light is.", "I only look like a rock.", "Is the Ice Age over yet?", "Shh. I’m glowing.", "It was so dark in here.", "Warm hands. Thank you.", "I saved this for you.", "Careful, I sparkle.", "Don’t tell the other rocks.", "Plain outside. Ta-da inside!", "You found my good side."] },
  "c-library": { read: ["Psst… read me.", "Finally, a reader!", "Just one page. Then one more.", "300 years on that shelf!", "Don’t fold my corners.", "Now, where did we leave off?", "You picked me! Out of all of them!", "I know how it ends. I won’t say.", "Is it bedtime story time?", "The others are so jealous.", "Mind the dust.", "Chapter one. Get comfortable.", "Careful, I’m a page-turner."] },
  "c-paper-canyon": {
    night: ["Good night!", "Lights out.", "Sweet dreams, canyon.", "There. All tucked in.", "Who’s afraid of the dark?", "The stars were waiting for this.", "Bats, your turn!", "Shh, the crane is asleep.", "Time for scary stories.", "Make a wish.", "Who brought marshmallows?", "No more pages. Go to sleep."],
    day: ["Good morning!", "Rise and shine!", "Coffee, anyone?", "Who turned the sun on?", "Well, that was a short night.", "New day, same canyon.", "Already? I just closed my eyes.", "Everybody up!", "Hello, sunshine.", "Bats, bedtime!", "Look at those colors!", "I slept like paper."] },
  "c-bottle": { storm: ["Hold on, everyone!", "Is that all you’ve got?", "Who is shaking the bottle?!", "All hands on deck!", "The soup! Save the soup!", "Now THIS is sailing!", "I want my mother.", "Nobody panic. I’m panicking.", "Captain, which way is up?", "There goes my hat!", "Hard to starboard! No, port!", "I signed up for a cruise.", "Is that a wave or a wall?"] },
  "c-morpho": {
    dazzle: ["Ta-da!", "Boo! Did my eyes scare you?", "Blue enough for you?", "And that’s why I wear this.", "Oops. Glitter everywhere.", "Did you blink? I can go again.", "I practiced that all summer.", "Tickles! Do that again.", "Brown is just my coat.", "Watch this. No, watch THIS.", "Sorry, I sparkle when I’m happy.", "The rainforest says hello."],
    sit: ["Hi! Mind if I rest here?", "You make a lovely flower.", "Just catching my breath.", "Don’t move. This is perfect.", "I flew a long way to meet you.", "Best seat in the garden.", "Are you a leaf? A kind one.", "Oh, hello, you.", "My wings say thank you.", "I’ll stay a little while.", "I was a caterpillar last week.", "You hold so still. I like you.", "Is this spot taken?"] },
  "c-koi": {
    drop: ["Plop!", "Ooh, what was that?", "Snack incoming!", "Dibs!", "Is that for me?", "Race you!", "Dinner bell!", "It’s raining snacks!", "I smell crumbs.", "Wait for me!", "Save me some!", "Something fell. Something tasty.", "Here I come!"],
    eat: ["Yummy!", "Nom nom nom.", "More, please!", "Got it!", "Hey, that one was mine!", "Is it dinner already?", "Compliments to the chef.", "Did you bring seconds?", "Mmm, crunchy.", "Gulp!", "I wasn’t even hungry.", "Same time tomorrow?", "Again! Again!"] },
  "c-cereus": { open: ["Just for tonight.", "You stayed, so I opened.", "I waited all year for this.", "Come closer. Breathe in.", "Don’t tell the daisies.", "The moon said you’d come.", "By morning I’ll be gone.", "One night is plenty.", "Good things open slowly.", "What lovely patience you have.", "I don’t do mornings.", "Look now. Remember later."] },
  "c-movement": { tick: ["Tick, tick, tick…", "You found my heart.", "Don’t rush me.", "Every wheel knows its neighbor.", "Right on time.", "Mind your fingers!", "Time flies. I just count.", "Busy, busy, busy.", "No batteries. Just patience.", "It’s always now in here.", "Oh! You’re looking at my gears.", "I never skip a beat.", "Six thousand ticks an hour. Easy."],
    apart: ["Well. Now you know what’s inside.", "I was using those!", "Nobody move. I dropped a screw.", "Time out.", "Was that one important?", "I feel… lighter.", "My warranty!", "Two hundred parts. Good luck.", "Boing.", "Don’t worry. I know where it all goes.", "Time really does fly.", "You break it, I fix it.", "I’ve come undone."] },
  // (The cat says what goes with what it’s doing, and with where the hand is: scenes/cat.js, did.)
  "c-cat": {
    purr: ["Purrrr…", "Don’t stop.", "Right there. Yes.", "Prrrrrrp.", "You may continue.", "Mmm… five more minutes.", "My favorite human.", "Zzz… purr… zzz…"],
    head: ["Mrrrp!", "Boop accepted.", "I was dreaming about fish.", "You’re hired.", "Yes, the forehead. Excellent."],
    chin: ["Chin! Yes! The chin!", "Ohh, that’s the spot.", "How did you know?", "A little to the left…"],
    ear: ["That tickles!", "Behind the ear. Genius.", "Did I hear a treat bag?", "Twitch, twitch."],
    belly: ["The belly is a trap.", "Fine. Three rubs. Only three.", "So soft, right? I know.", "Bold move, human."],
    toes: ["Those are my toe beans.", "Hands off the paws.", "Paw inspection? Again?"],
    tail: ["Not the tail.", "That’s attached, you know.", "Thwap!", "Excuse me?"],
    cross: ["Too fast!", "Gently, please.", "I have claws, remember?", "Grrrr.", "Do I look like a carpet?"],
    up: ["Hey! I was sleeping.", "Is it breakfast?", "Mrow?!", "What year is it?", "This had better be tuna.", "Fine. I’m up. Happy?"],
    wash: ["You messed up my hair.", "A cat has standards.", "Lick, lick, lick."],
    scratch: ["Scritch, scritch, scritch.", "Ooh, an itch.", "Almost… got it…"],
    shake: ["Brrrrr! Much better.", "Fluff restored.", "And… reset."],
    down: ["Good night. Again.", "Nobody saw that.", "Wake me for dinner.", "Now, where was I? Zzz…"],
    roll: ["Mmf. Other side.", "So comfy.", "Don’t mind me."],
  },
};
/** The cat’s lines while it’s only being stroked: they follow the hand, but not at every step of it. */
export const mild = (what: string) => ["purr", "head", "chin", "ear", "belly", "toes"].includes(what);

const left = new Map<string, string[]>(), last = new Map<string, string>();
export const speaks = (id: string, what: string | null | undefined): what is string => !!what && !!WORDS[id]?.[what];
/** The next thing it has to say about this. */
export function nextLine(id: string, what: string): string {
  const key = `${id}/${what}`, all = WORDS[id][what]; let bag = left.get(key);
  if (!bag) bag = all.slice(1).sort(() => Math.random() - 0.5).concat(all[0]);
  else if (!bag.length) { bag = all.slice().sort(() => Math.random() - 0.5); if (bag[bag.length - 1] === last.get(key)) bag.reverse(); }
  const text = bag.pop()!; left.set(key, bag); last.set(key, text); return text;
}
