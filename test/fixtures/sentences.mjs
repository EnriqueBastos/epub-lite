const NOUNS = "lantern harbour orchard letter staircase river clockmaker garden bridge window traveller kettle market chimney ferry mountain notebook violin cellar meadow baker lighthouse carriage winter shadow village compass teacher corridor candle sailor library storm pocket kitchen witness island machine doorway neighbour".split(" ");
const VERBS = "followed remembered carried answered opened crossed watched repaired forgot counted painted borrowed described measured surrounded abandoned recognised welcomed interrupted protected".split(" ");
const ADJECTIVES = "quiet narrow patient crooked bright forgotten heavy distant curious ordinary silver restless gentle unfinished stubborn hollow warm uncertain enormous careful".split(" ");
const PLACES = "beneath the old bridge|beyond the last houses|along the empty shore|behind the station|near the market square|above the bakery|between two rainy afternoons|under a pale sky|at the edge of the forest|inside the locked drawer".split("|");
const ENDINGS = [".", ".", ".", ".", "?", " — or so it seemed."];

const capitalize = (text) => text.replace(/^(“?)(.)/, (_, quote, letter) => quote + letter.toUpperCase());

const fixArticles = (text) => text.replace(/ a ([aeiou])/g, " an $1");

export const noun = (random) => random.pick(NOUNS);

export const adjective = (random) => random.pick(ADJECTIVES);

const thing = (random) => `${random.pick(["the", "a", "every", "that"])} ${random.chance(0.6) ? `${adjective(random)} ` : ""}${noun(random)}`;

const verb = (random) => random.pick(VERBS);

const place = (random) => random.pick(PLACES);

const FORMS = [
  (r) => `${thing(r)} ${verb(r)} ${thing(r)} ${place(r)}`,
  (r) => `${place(r)}, ${thing(r)} ${verb(r)} ${thing(r)}`,
  (r) => `nobody ${verb(r)} ${thing(r)}, and ${thing(r)} ${verb(r)} ${thing(r)}`,
  (r) => `“I ${verb(r)} ${thing(r)} ${place(r)},” said ${thing(r)}`,
  (r) => `when ${thing(r)} ${verb(r)} ${thing(r)}, ${thing(r)} ${verb(r)} ${thing(r)} ${place(r)}`,
];

export const english = (random) => fixArticles(capitalize(random.pick(FORMS)(random))) + random.pick(ENDINGS);

const ARABIC = {
  nouns: "الكتاب البيت النهر القمر الطريق المدينة الحديقة النافذة المسافر البحر الجبل الشجرة الرسالة السفينة الليل المعلم الباب السوق".split(" "),
  verbs: "رأى فتح عبر حمل نسي كتب تذكر وجد ترك رسم".split(" "),
  adjectives: "القديم الهادئ البعيد الصغير الجميل الواسع الغريب المضيء".split(" "),
  places: ["قرب الشاطئ", "تحت السماء", "خلف الجدار", "في آخر المساء", "عند طرف الغابة", "بين التلال"],
};

export function arabic({ pick }) {
  const { nouns, verbs, adjectives, places } = ARABIC;
  return `${pick(verbs)} ${pick(nouns)} ${pick(adjectives)} ${pick(nouns)} ${pick(places)}، ثم ${pick(verbs)} ${pick(nouns)} ${pick(places)}.`;
}

const JAPANESE = {
  places: "橋の下で 朝が来る前に 駅の裏で 冬の終わりに 誰もいない道で 窓辺で".split(" "),
  people: "彼女は 旅人は 先生は 少年は".split(" "),
  things: "古い灯台 静かな港 小さな手紙 青い自転車 眠らない時計 遠くの山 雨の庭 忘れられた鍵 銀色の川 夜の図書館".split(" "),
  verbs: "を見つめていた を思い出した に近づいた を運んでいった の前で立ち止まった を誰にも話さなかった".split(" "),
};

export function japanese({ pick, chance }) {
  const { places, people, things, verbs } = JAPANESE;
  const statement = `${pick(places)}${pick(people)}${pick(things)}${pick(verbs)}。`;
  return chance(0.3) ? `${statement}「${pick(things)}はどこですか」と聞いた。` : statement;
}

const CHINESE = {
  times: "清晨 傍晚 冬天过后 雨停的时候".split(" "),
  people: "旅人 老师 船长 邻居".split(" "),
  verbs: "看见了 想起了 带走了 走近了 忘记了 画下了".split(" "),
  things: "旧灯塔 安静的港口 一封短信 蓝色的自行车 远处的山 雨中的花园 银色的河流 夜里的图书馆".split(" "),
  links: "然后 却 又".split(" "),
};

export function chinese({ pick }) {
  const { times, people, verbs, things, links } = CHINESE;
  return `${pick(times)}，${pick(people)}${pick(verbs)}${pick(things)}，${pick(links)}${pick(verbs)}${pick(things)}。`;
}
