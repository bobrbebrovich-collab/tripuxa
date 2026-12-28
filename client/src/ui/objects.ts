import type { Poi } from '../api.ts'

/** Объёмные предметы: Fluent Emoji, Microsoft, лицензия MIT. */
export const obj = (name: string) => `${import.meta.env.BASE_URL}obj/${name}.webp`

const DISH: Record<string, [string, string]> = {
  pizza: ['pizza', '#e2532f'], spaghetti: ['spaghetti', '#d9432f'], sushi: ['sushi', '#f0593c'], bento: ['bento_box', '#7a5cd6'], bowl: ['steaming_bowl', '#d4274f'], dumpling: ['dumpling', '#d98a2b'], burger: ['hamburger', '#e08a1e'], meat: ['cut_of_meat', '#c8324a'],
  shrimp: ['shrimp', '#ef6a3a'], fish: ['fish', '#1d86d8'], curry: ['curry_rice', '#e8811c'], wrap: ['stuffed_flatbread', '#5f9a34'], croissant: ['croissant', '#c97b34'], salad: ['green_salad', '#3f9b4b'], pot: ['pot_of_food', '#d9692a'], taco: ['taco', '#dfa31f'],
  pan: ['shallow_pan_of_food', '#e0a020'], chicken: ['poultry_leg', '#d5702f'], eggs: ['cooking', '#7b63c9'], plate: ['plate', '#8a6fd1'], coffee: ['hot_beverage', '#9a5f3e'], wine: ['wine_glass', '#c02f78'], cocktail: ['cocktail_glass', '#5fae3a'], beer: ['beer_mug', '#dd9a1c'],
}
const CUISINE: [RegExp, keyof typeof DISH][] = [
  [/pizza/, 'pizza'], [/italian/, 'spaghetti'], [/sushi/, 'sushi'], [/ramen|noodle|vietnam|asian|korean|taiwan|soup/, 'bowl'], [/japan/, 'bento'], [/chin|dim_sum|dumpling/, 'dumpling'], [/burger|american|sandwich/, 'burger'],
  [/steak|barbecue|bbq|grill|brazil|argentin/, 'meat'], [/seafood/, 'shrimp'], [/fish|portug/, 'fish'], [/india|thai|pakist|nepal|singap|malay|indones|halal/, 'curry'], [/turk|doner|kebab|eastern|leban|arab|falafel|moroc|egypt/, 'wrap'], [/mexic|taco/, 'taco'],
  [/french|bakery|swiss|austria/, 'croissant'], [/span|catal|tapas|paella/, 'pan'], [/georg|armen|caucas|russ|tatar|uzbek|czech|german|africa|local|region/, 'pot'], [/vegan|vegetar|mediterr|greek|health/, 'salad'], [/breakfast|brunch|pancake/, 'eggs'], [/chicken/, 'chicken'],
]
const SIGHT: Record<string, [string, string]> = {
  museum: ['framed_picture', '#c47a2c'], gallery: ['framed_picture', '#c47a2c'], church: ['church', '#a9683c'], mosque: ['mosque', '#d18a1f'], synagogue: ['synagogue', '#b98a4a'], shrine: ['shinto_shrine', '#d9442f'], temple: ['hindu_temple', '#dd8a1f'], pagoda: ['japanese_castle', '#d02f5e'],
  castle: ['castle', '#a83bb0'], fort: ['castle', '#a83bb0'], palace: ['castle', '#a83bb0'], bridge: ['bridge_at_night', '#6d4fc4'], beach: ['beach_with_umbrella', '#d8a02a'], peak: ['mountain', '#4d9660'], park: ['deciduous_tree', '#3c9a4a'], garden: ['deciduous_tree', '#3c9a4a'], lake: ['national_park', '#2f86d6'],
  waterfall: ['national_park', '#2f86d6'], bay: ['national_park', '#2f86d6'], island: ['beach_with_umbrella', '#d8a02a'], fountain: ['fountain', '#2f94c4'], statue: ['moai', '#7a8791'], monument: ['classical_building', '#5b7fa8'], memorial: ['classical_building', '#5b7fa8'], theatre: ['performing_arts', '#d2692f'],
  'opera house': ['performing_arts', '#d2692f'], tower: ['tokyo_tower', '#df5a36'], marketplace: ['shopping_bags', '#2f8fd8'], mall: ['shopping_bags', '#2f8fd8'], department_store: ['shopping_bags', '#2f8fd8'], theme_park: ['ferris_wheel', '#d9912b'], attraction: ['glowing_star', '#d79a1c'],
}
/** Предмет и цвет карточки: блюдо для ресторана, символ для места. */
export function lookOf(p: Poi): { obj: string; color: string } {
  const pick = ([o, color]: [string, string]) => ({ obj: o, color })
  if (p.kind === 'cafe') return pick(DISH.coffee)
  if (p.kind === 'bar') return pick(DISH[/beer|pub|brew/i.test(p.name + p.sort) ? 'beer' : /wine|vin|enot/i.test(p.name) ? 'wine' : 'cocktail'])
  if (p.kind === 'food') { const c = `${p.cuisine?.join(' ') ?? ''} ${/pizz|пицц/i.test(p.name) ? 'pizza' : ''}`.toLowerCase(); if (/enoteca|wine|vino/i.test(p.name)) return pick(DISH.wine); return pick(DISH[CUISINE.find(([re]) => re.test(c))?.[1] ?? 'plate']) }
  if (p.kind === 'shopping') return pick(SIGHT.mall)
  return pick(SIGHT[p.sort] ?? (p.kind === 'nature' ? SIGHT.park : ['classical_building', '#2f7fc4']))
}

export const buzz = (ms = 8) => { try { navigator.vibrate?.(ms) } catch { /* нет вибрации */ } }
