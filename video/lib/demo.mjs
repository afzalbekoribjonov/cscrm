/**
 * Video darslardagi namunaviy biznes — "Namuna Gilam".
 *
 * Hammasi TO'QIMA: faqat shu kompyuterdagi Firebase emulyatorida yaratiladi.
 * Login, parol, PIN va telefon raqamlar haqiqiy emas — videoda ekranda
 * ko'rinishi mumkin.
 */

export const BUSINESS = {
  name: 'Namuna Gilam',
  login: 'namuna',
  password: 'Namuna2026',
  phone: '+998901234567',
};

/** Xizmatlar (narxlar so'mda). */
export const PRODUCTS = [
  { name: 'Gilam yuvish', method: 'm2', price: 12000 },
  { name: 'Ipak gilam yuvish', method: 'm2', price: 20000 },
  { name: 'Adyol yuvish', method: 'kichik_katta', priceSmall: 40000, priceLarge: 60000 },
  { name: 'Parda yuvish', method: 'metr', price: 15000 },
  { name: 'Kiyim yuvish', method: 'kg', price: 25000 },
];

/**
 * Xodimlar. `sections` — bo'limlar, `permissions` — qo'shimcha vakolatlar
 * (kalitlar ilovadagi `StaffPermission` bilan bir xil).
 */
export const EMPLOYEES = [
  {
    key: 'dilnoza',
    firstName: 'Dilnoza',
    phone: '+998901112233',
    pin: '20262701',
    sections: ['yangi', 'ombor'],
    permissions: ['view_phone', 'comment', 'edit_order', 'assign_courier'],
    pay: { type: 'fixed', monthly: 3000000, pieces: [] },
  },
  {
    key: 'jasur',
    firstName: 'Jasur',
    phone: '+998902223344',
    pin: '31415926',
    sections: ['yuvish'],
    permissions: ['measure', 'comment'],
    pay: { type: 'piece', monthly: 0, pieces: ['wash'] },
  },
  {
    key: 'malika',
    firstName: 'Malika',
    phone: '+998903334455',
    pin: '27182818',
    sections: ['qadoqlash'],
    permissions: ['rewash', 'comment'],
    pay: { type: 'piece', monthly: 0, pieces: ['pack'] },
  },
  {
    key: 'sardor',
    firstName: 'Sardor',
    phone: '+998904445566',
    pin: '16180339',
    sections: ['yetgazma'],
    permissions: ['view_phone', 'comment'],
    pay: { type: 'mixed', monthly: 1500000, pieces: ['courier'] },
  },
];

/** Mijozlar (to'qima ismlar va raqamlar). */
export const CUSTOMERS = [
  { name: 'Aziza opa', phone: '+998935550101', address: "Chilonzor 9-kvartal, 14-uy" },
  { name: 'Rustam aka', phone: '+998935550102', address: "Yunusobod 4-mavze, 21-uy" },
  { name: 'Nodira', phone: '+998935550103', address: "Sergeli, Yangi hayot ko'chasi 7" },
  { name: 'Bahodir', phone: '+998935550104', address: "Mirzo Ulug'bek, Buyuk Ipak Yo'li 45" },
  { name: 'Gulnora', phone: '+998935550105', address: "Olmazor, Qorasaroy 12" },
  { name: 'Shoxrux', phone: '+998935550106', address: "Yashnobod, Mahtumquli 3" },
  { name: 'Madina', phone: '+998935550107', address: "Chilonzor 19-kvartal, 2-uy" },
  { name: 'Otabek', phone: '+998935550108', address: "Yakkasaroy, Shota Rustaveli 30" },
];
