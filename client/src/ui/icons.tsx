import type { FC, SVGProps } from 'react'
import {
  Icon28AddOutline, Icon28ArrowRightOutline, Icon28BriefcaseOutline, Icon28BuildingOutline, Icon28BusOutline, Icon28CalendarOutline, Icon28CancelOutline, Icon28CarOutline,
  Icon28CheckCircleOutline, Icon28ChevronBack, Icon28ChevronDownOutline, Icon28ChevronRightOutline, Icon28ClockOutline, Icon28CloudOutline, Icon28CoffeeSteamOutline, Icon28CompassOutline, Icon28CopyOutline,
  Icon28DeleteOutline, Icon28DiscountOutline, Icon28PaymentCardOutline, Icon28ShoppingCartOutline, Icon28WalletOutline, Icon28DocumentOutline, Icon28DoneOutline, Icon28DownloadOutline, Icon28EditOutline, Icon28GlobeOutline, Icon28HomeOutline, Icon28InfoOutline, Icon28Like, Icon28LikeOutline, Icon28LocationMapOutline,
  Icon28MinusOutline, Icon28MoneyCircleOutline, Icon28MoreHorizontal, Icon28PhoneOutline, Icon28PlaceOutline, Icon28PlaneOutline, Icon28SearchOutline, Icon28Send, Icon28SettingsOutline, Icon28ShareExternalOutline,
  Icon28SlidersOutline, Icon28SnowflakeOutline, Icon28StarsOutline, Icon28SunOutline, Icon28TicketOutline, Icon28TrainOutline, Icon28UserOutline, Icon28WarningTriangleOutline, Icon28WaterDropOutline,
} from '@vkontakte/icons'

type P = Omit<SVGProps<SVGSVGElement>, 'width' | 'height' | 'ref'> & { width?: number; height?: number }
const line = (d: string): FC<P> => (p) => (
  <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d={d} /></svg>
)
/** Один набор иконок на всё приложение. Недостающие нарисованы в той же сетке 28×28 с линией 2 px. */
const set = {
  add: Icon28AddOutline, arrow: Icon28ArrowRightOutline, trips: Icon28BriefcaseOutline, building: Icon28BuildingOutline, bus: Icon28BusOutline, calendar: Icon28CalendarOutline, close: Icon28CancelOutline, car: Icon28CarOutline,
  check: Icon28CheckCircleOutline, back: Icon28ChevronBack, down: Icon28ChevronDownOutline, right: Icon28ChevronRightOutline, clock: Icon28ClockOutline, cloud: Icon28CloudOutline, cafe: Icon28CoffeeSteamOutline, compass: Icon28CompassOutline, copy: Icon28CopyOutline,
  trash: Icon28DeleteOutline, doc: Icon28DocumentOutline, done: Icon28DoneOutline, download: Icon28DownloadOutline, edit: Icon28EditOutline, globe: Icon28GlobeOutline, home: Icon28HomeOutline, info: Icon28InfoOutline, liked: Icon28Like, like: Icon28LikeOutline, map: Icon28LocationMapOutline,
  minus: Icon28MinusOutline, money: Icon28MoneyCircleOutline, more: Icon28MoreHorizontal, phone: Icon28PhoneOutline, place: Icon28PlaceOutline, plane: Icon28PlaneOutline, search: Icon28SearchOutline, send: Icon28Send, settings: Icon28SettingsOutline, share: Icon28ShareExternalOutline,
  filters: Icon28SlidersOutline, snow: Icon28SnowflakeOutline, stars: Icon28StarsOutline, wallet: Icon28WalletOutline, card: Icon28PaymentCardOutline, discount: Icon28DiscountOutline, cart: Icon28ShoppingCartOutline, sun: Icon28SunOutline, ticket: Icon28TicketOutline, train: Icon28TrainOutline, user: Icon28UserOutline, warning: Icon28WarningTriangleOutline, rain: Icon28WaterDropOutline,
  bed: line('M4 7v14M4 17.5h20V21M24 17.5V15a4 4 0 0 0-4-4h-7v6.5M8.5 14.2a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4Z'),
  food: line('M9 4v20M5.5 4v5.5a3.5 3.5 0 0 0 7 0V4M20 24V4c-2.8 1.2-4 4.4-4 8v3.5h4'),
  swap: line('M9.5 5v17M5 17.5 9.5 22l4.5-4.5M18.5 23V6M14 10.5 18.5 6l4.5 4.5'),
  list: line('M10 7.5h13M10 14h13M10 20.5h13M5 7.5h.01M5 14h.01M5 20.5h.01'),
  walk: line('M15.5 5.6a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8ZM9 13l2.5-3.5L15 9l-1.6 6.4L17 19l1 5.5M12.6 17.5 9 24.5M15 9l2 3.5 3.5 1'),
  bike: line('M7 22a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM21 22a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM7 18l4-8h7l3 8M11 10l4 8M9.5 7H12M16.5 6h2l-.5 4'),
} satisfies Record<string, FC<P>>
export type IconName = keyof typeof set
export function Icon({ name, size = 24, ...rest }: { name: IconName; size?: number } & Omit<P, 'name' | 'width' | 'height'>) {
  const C = set[name] as FC<P>
  return <C width={size} height={size} aria-hidden {...rest} />
}
