/** Unit codes the app recognises, with the printed forms that mean the same. */
const UNIT_FORMS: Record<string, string> = {
  PCS: "ea,each,no,nos,nr,pc,pcs,pce,piece,pieces,unit,units",
  SET: "set,sets",
  KIT: "kit,kits",
  KG: "kg,kgs,kilogram,kilograms",
  G: "g,gram,grams",
  T: "t,ton,tons,tonne,tonnes,mt",
  LB: "lb,lbs",
  M: "m,mtr,mtrs,meter,meters,metre,metres",
  MM: "mm",
  CM: "cm",
  FT: "ft,feet,foot",
  M2: "m2,sqm",
  M3: "m3,cbm",
  L: "l,ltr,ltrs,litre,litres,liter,liters",
  GAL: "gal,gallon,gallons",
  BOX: "box,boxes,bx",
  PACK: "pack,packs,pkt,packet,packets,pk",
  ROLL: "roll,rolls",
  PAIR: "pair,pairs,pr",
  DRUM: "drum,drums",
  PAIL: "pail,pails",
  CAN: "can,cans",
  BAG: "bag,bags",
  BOTTLE: "bottle,bottles,btl",
  SHEET: "sheet,sheets,sht",
  LEN: "len,length,lengths",
  LOT: "lot,lots",
  JOB: "job,ls,lumpsum",
  HR: "hr,hrs,hour,hours",
  DAY: "day,days",
};

const CODE_BY_FORM = new Map(
  Object.entries(UNIT_FORMS).flatMap(([code, forms]) =>
    [code.toLowerCase(), ...forms.split(",")].map((form) => [form, code] as const),
  ),
);

/** Standard code for a printed unit, or "" when it is not a known unit. */
export const unitCodeFor = (printed: string) =>
  CODE_BY_FORM.get(printed.toLowerCase().replace(/[^a-z0-9]/g, "")) ?? "";
