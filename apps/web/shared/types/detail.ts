import type {
  GeoPoint,
  IsoDate,
  OpeningHoursMode,
  OpeningStatus,
  SearchAmenity,
  SearchDiscount,
  SpecialDay,
  Weekday,
  WeeklyHours,
} from '@mundopekes/core'
import type { AgeSpanYears, LocalizedText, SearchResultItem } from './search'

export interface DetailContact {
  phone: string | null
  website: string | null
  whatsappUrl: string | null
  directionsUrl: string | null
  wazeUrl: string | null
}

export interface DetailHours {
  weekly: WeeklyHours | null
  isOpenNow: boolean | null
  today: Weekday
  status: OpeningStatus
  mode: OpeningHoursMode | null
  specialDays: SpecialDay[]
  notes: LocalizedText | null
  verifiedAt: IsoDate | null
}

export interface PlaceDetail {
  id: string
  name: LocalizedText
  description: LocalizedText | null
  images: string[]
  cityName: string | null
  address: string | null
  location: GeoPoint | null
  contact: DetailContact
  hours: DetailHours
  amenities: SearchAmenity[]
  discounts: SearchDiscount[]
  isFree: boolean
  price: number | null
  ageSpan: AgeSpanYears | null
  activities: SearchResultItem[]
  updatedAt: string | null
}

export interface DetailVenue {
  id: string
  name: LocalizedText
  cityName: string | null
  address: string | null
  imageUrl: string | null
}

export interface ActivityDetail {
  id: string
  title: LocalizedText
  description: LocalizedText | null
  categoryName: LocalizedText | null
  categorySlug: string | null
  images: string[]
  venue: DetailVenue | null
  location: GeoPoint | null
  contact: DetailContact
  hours: DetailHours
  amenities: SearchAmenity[]
  discounts: SearchDiscount[]
  isFree: boolean
  price: number | null
  ageSpan: AgeSpanYears | null
  moreAtPlace: SearchResultItem[]
  updatedAt: string | null
}
