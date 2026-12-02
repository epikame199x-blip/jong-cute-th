export const salon = {
  id: 'salon',
  name: 'ละมุน แฮร์ สตูดิโอ',
  address: 'ทองหล่อ, กรุงเทพฯ',
  hours: [10, 20],
  services: [
    { id: 'cut', name: 'ตัดผมและจัดทรง', duration: 60, price: 350 },
    { id: 'color', name: 'ทำสีผม', duration: 120, price: 1200 },
    { id: 'wash', name: 'สระและไดร์', duration: 30, price: 250 },
    { id: 'repair', name: 'ทรีตเมนต์บำรุงผม', duration: 60, price: 590 }
  ],
  resources: [
    { name: 'ช่างมายด์', capacity: 1, role: 'Senior Stylist', initial: 'ม', tone: 'lilac' },
    { name: 'ช่างต้น', capacity: 1, role: 'Hair Stylist', initial: 'ต', tone: 'mint' },
    { name: 'ช่างแพรว', capacity: 1, role: 'Hair Colorist', initial: 'พ', tone: 'peach' }
  ],
  items: [
    { id: 'facial', name: 'นวดศีรษะ', price: 200 },
    { id: 'serum', name: 'เซรั่มบำรุงผม', price: 390 }
  ]
};
