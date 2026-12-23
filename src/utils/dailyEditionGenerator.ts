import type { ClueTone, CrosswordSlot, DailyEdition, DailyPuzzle } from '../types/puzzle.ts';
import {
  generateAndFillRandom12x12,
  syncSlotsWithGrid,
} from './crossword12x12.ts';
import { buildSecondPuzzleData, findExactHiddenSentences } from './hiddenSentence.ts';
import { formatTurkishDate, getTodayIsoDate, normalizeClueTerminology } from './turkish.ts';

interface DailyThemePreset {
  theme: string;
  tone: ClueTone;
  seedWords: string[];
}

const DAILY_THEMES: DailyThemePreset[] = [
  {
    theme: 'Anadolu ve Genel Kültür',
    tone: 'Klasik Gazete',
    seedWords: ['ANKARA', 'MİMAR', 'PUSULA', 'DENİZ', 'KİTAP'],
  },
  {
    theme: 'Bilim ve Keşif',
    tone: 'Genel Kültür',
    seedWords: ['BİLİM', 'ATOM', 'EVREN', 'DENEY', 'MİKROSKOP'],
  },
  {
    theme: 'Edebiyat ve Sanat',
    tone: 'Klasik Gazete',
    seedWords: ['ROMAN', 'ŞİİR', 'MÜZİK', 'RESİM', 'SAHNE'],
  },
  {
    theme: 'Doğa ve Coğrafya',
    tone: 'Genel Kültür',
    seedWords: ['ORMAN', 'NEHİR', 'ADA', 'BULUT', 'TOPRAK'],
  },
  {
    theme: 'Tarih ve Medeniyet',
    tone: 'Akademik & Net',
    seedWords: ['TARİH', 'ANIT', 'KALE', 'MÜZE', 'SANAT'],
  },
  {
    theme: 'Günlük Yaşam',
    tone: 'Eğlenceli & İmalı',
    seedWords: ['SOFRA', 'KAHVE', 'SABAH', 'PAZAR', 'SEVGİ'],
  },
  {
    theme: 'Spor ve Hareket',
    tone: 'Genel Kültür',
    seedWords: ['KOŞU', 'MAÇ', 'SAHA', 'TAKIM', 'ZAFER'],
  },
];

// Curated fast offline Turkish crossword clues so generated puzzles are 100% playable offline immediately
const QUICK_TURKISH_CLUES: Record<string, { clue: string; hint: string; category: string }> = {
  AD: { clue: 'İsim', hint: 'Kimlik bilgisi', category: 'Dil' },
  AK: { clue: 'Beyaz renk', hint: 'Kar rengi', category: 'Genel' },
  AL: { clue: 'Kırmızı renk', hint: 'Bayrak rengi', category: 'Genel' },
  AN: { clue: 'Çok kısa zaman', hint: 'Saniyeden kısa', category: 'Zaman' },
  AR: { clue: 'Utanma duygusu', hint: 'Haya', category: 'Duygu' },
  AS: { clue: 'İskambilde birli', hint: 'En yüksek kart', category: 'Oyun' },
  AT: { clue: 'Binek hayvanı', hint: 'Dört nala koşar', category: 'Doğa' },
  AV: { clue: 'Yaban hayvanı yakalama', hint: 'Avcılık', category: 'Genel' },
  AY: { clue: 'Dünya uydusu', hint: 'Gece parlar', category: 'Bilim' },
  AZ: { clue: 'Çok olmayan', hint: 'Kıt', category: 'Genel' },
  EL: { clue: 'Tutma organı', hint: 'Beş parmaklı', category: 'Anatomi' },
  EN: { clue: 'Genişlik ölçüsü', hint: 'Boy karşıtı', category: 'Ölçü' },
  ER: { clue: 'En düşük rütbeli asker', hint: 'Erken vakit', category: 'Genel' },
  EŞ: { clue: 'Benzer, ortak', hint: 'Hayat arkadaşı', category: 'Genel' },
  ET: { clue: 'Kas dokusu besini', hint: 'Kasap ürünü', category: 'Gıda' },
  EV: { clue: 'Konut, mesken', hint: 'Aile yuvası', category: 'Yaşam' },
  İZ: { clue: 'Bırakılan belirti', hint: 'Ayak izi', category: 'Genel' },
  İÇ: { clue: 'Dış karşıtı', hint: 'Dahil', category: 'Genel' },
  İL: { clue: 'Şehir, vilayet', hint: 'İlçeden büyük', category: 'Coğrafya' },
  İP: { clue: 'İnce halat, sicim', hint: 'Bağlama aracı', category: 'Araç' },
  İS: { clue: 'Duman lekesi', hint: 'Kurum', category: 'Genel' },
  İŞ: { clue: 'Emek, görev', hint: 'Meslek', category: 'Yaşam' },
  OK: { clue: 'Yayla atılan silah', hint: 'Sivri uçlu', category: 'Tarih' },
  ON: { clue: 'Dokuzdan sonraki sayı', hint: 'İki basamaklı ilk sayı', category: 'Matematik' },
  OT: { clue: 'Kısa yeşil bitki', hint: 'Çayır bitkisi', category: 'Doğa' },
  OY: { clue: 'Seçim tercihi', hint: 'Sandığa atılır', category: 'Toplum' },
  ÖZ: { clue: 'Bir şeyin aslı', hint: 'Çekirdek', category: 'Genel' },
  SU: { clue: 'İçilen yaşam sıvısı', hint: 'H2O', category: 'Doğa' },
  UN: { clue: 'Öğütülmüş tahıl tozu', hint: 'Ekmek ham maddesi', category: 'Gıda' },
  ÜÇ: { clue: 'İkiden sonraki sayı', hint: 'Üçgen kenar sayısı', category: 'Matematik' },
  ÜN: { clue: 'Şöhret, san', hint: 'Tanınırlık', category: 'Genel' },
  ÜS: { clue: 'Askeri harekât merkezi', hint: 'Matematikte kuvvet', category: 'Genel' },
  ADA: { clue: 'Dört yanı suyla çevrili kara', hint: 'Deniz ortası', category: 'Coğrafya' },
  AĞA: { clue: 'Köy büyüğü, bey', hint: 'Toprak sahibi', category: 'Kültür' },
  AŞK: { clue: 'Güçlü sevgi bağı', hint: 'Gönül tutkusu', category: 'Duygu' },
  ATA: { clue: 'Ced, büyükbaba', hint: 'Soy büyüğü', category: 'Tarih' },
  AYI: { clue: 'İri orman memelisi', hint: 'Kış uykusuna yatar', category: 'Doğa' },
  BAĞ: { clue: 'Üzüm bahçesi', hint: 'Düğüm, ilişki', category: 'Doğa' },
  BAL: { clue: 'Arı ürünü tatlı besin', hint: 'Petek tatlısı', category: 'Gıda' },
  BAR: { clue: 'İçecek sunulan yer', hint: 'Basınç birimi', category: 'Genel' },
  BAŞ: { clue: 'Kafa, kılavuz', hint: 'Başlangıç', category: 'Anatomi' },
  BEL: { clue: 'Gövdenin orta dar kısmı', hint: 'Toprak kazma aleti', category: 'Genel' },
  BEŞ: { clue: 'Bir eldeki parmak sayısı', hint: 'Dört ile altı arası', category: 'Matematik' },
  BEY: { clue: 'Saygı unvanı', hint: 'Eski yönetici', category: 'Kültür' },
  BİR: { clue: 'İlk sayma sayısı', hint: 'Tek', category: 'Matematik' },
  BUZ: { clue: 'Donmuş su', hint: 'Kışın gölde oluşur', category: 'Doğa' },
  CAM: { clue: 'Saydam sert madde', hint: 'Pencere malzemesi', category: 'Bilim' },
  CAN: { clue: 'Yaşam, ruh', hint: 'İçten dost', category: 'Genel' },
  ÇAĞ: { clue: 'Tarih dönemi, devir', hint: 'Uzun zaman dilimi', category: 'Tarih' },
  ÇAM: { clue: 'İğne yapraklı orman ağacı', hint: 'Dört mevsim yeşil', category: 'Doğa' },
  ÇAN: { clue: 'Ses çıkaran metal araç', hint: 'Zil benzeri', category: 'Genel' },
  ÇAY: { clue: 'Demlenen sıcak içecek', hint: 'Küçük akarsu', category: 'Gıda' },
  ÇÖL: { clue: 'Kurak kumluk bölge', hint: 'Yağışı çok az', category: 'Coğrafya' },
  DAĞ: { clue: 'Yüksek yeryüzü şekli', hint: 'Doruğu karlı', category: 'Coğrafya' },
  DAL: { clue: 'Ağaç kolu', hint: 'Yaprak taşır', category: 'Doğa' },
  DAM: { clue: 'Çatı üstü', hint: 'Tavan örtüsü', category: 'Mimari' },
  DAR: { clue: 'Geniş olmayan', hint: 'Sıkışık', category: 'Genel' },
  DEV: { clue: 'Çok iri masal varlığı', hint: 'Büyük', category: 'Kültür' },
  DİL: { clue: 'Konuşma ve tat organı', hint: 'Lisan', category: 'Dil' },
  DİŞ: { clue: 'Çiğneme organı', hint: 'Ağızda dizili', category: 'Anatomi' },
  DUA: { clue: 'Allah’a yakarış', hint: 'Niyaz', category: 'Kültür' },
  DÜN: { clue: 'Bugünden önceki gün', hint: 'Geçmiş gün', category: 'Zaman' },
  DÜŞ: { clue: 'Rüya, hayal', hint: 'Uyku görüntüsü', category: 'Genel' },
  EFE: { clue: 'Ege yiğidi', hint: 'Zeybek', category: 'Kültür' },
  ELA: { clue: 'Sarıya çalan kestane rengi', hint: 'Göz rengi', category: 'Genel' },
  FİL: { clue: 'Hortumlu dev memeli', hint: 'Satranç taşı', category: 'Doğa' },
  GAR: { clue: 'Büyük tren istasyonu', hint: 'Demiryolu durağı', category: 'Ulaşım' },
  GAZ: { clue: 'Uçucu akışkan hal', hint: 'Katı ve sıvı dışı', category: 'Bilim' },
  GOL: { clue: 'Futbolda kale sayısı', hint: 'Fileye giden top', category: 'Spor' },
  GÖK: { clue: 'Sema, gökyüzü', hint: 'Mavi kubbe', category: 'Doğa' },
  GÖL: { clue: 'Karayla çevrili durgun su', hint: 'Tatlı su birikintisi', category: 'Coğrafya' },
  GÖZ: { clue: 'Görme organı', hint: 'Bakış penceresi', category: 'Anatomi' },
  GÜL: { clue: 'Dikenli güzel kokulu çiçek', hint: 'Tebessüm et', category: 'Doğa' },
  GÜN: { clue: '24 saatlik zaman', hint: 'Güneş ışığı', category: 'Zaman' },
  GÜZ: { clue: 'Sonbahar mevsimi', hint: 'Yaprak dökümü', category: 'Doğa' },
  HAK: { clue: 'Adalet payı, doğru', hint: 'Hukuki yetki', category: 'Toplum' },
  HAL: { clue: 'Durum, vaziyet', hint: 'Sebze pazarı', category: 'Genel' },
  HAN: { clue: 'Eski yolcu konaklama yeri', hint: 'Hükümdar unvanı', category: 'Tarih' },
  HIZ: { clue: 'Sürat', hint: 'Birim zamandaki yol', category: 'Bilim' },
  HİS: { clue: 'Duygu, sezgi', hint: 'İçsel algı', category: 'Duygu' },
  ISI: { clue: 'Sıcaklık enerjisi', hint: 'Kalori ile ölçülür', category: 'Bilim' },
  IRK: { clue: 'Biyolojik köken grubu', hint: 'Soy', category: 'Bilim' },
  İKİ: { clue: 'Birden sonraki sayı', hint: 'Çift', category: 'Matematik' },
  İLK: { clue: 'En öndeki, birinci', hint: 'Son karşıtı', category: 'Genel' },
  İYİ: { clue: 'Olumlu, nitelikli', hint: 'Kötü karşıtı', category: 'Genel' },
  JET: { clue: 'Tepkili hızlı uçak', hint: 'Süratli taşıt', category: 'Teknoloji' },
  KAL: { clue: 'Maden arıtma işlemi', hint: 'Durma eylemi', category: 'Genel' },
  KAN: { clue: 'Damarlarda dolaşan sıvı', hint: 'Kırmızı yaşam sıvısı', category: 'Anatomi' },
  KAR: { clue: 'Kışın yağan beyaz yağış', hint: 'Kazanç', category: 'Doğa' },
  KAŞ: { clue: 'Göz üstü kıl yayı', hint: 'Yüzük taşı yuvası', category: 'Anatomi' },
  KAT: { clue: 'Yapı düzeyi, tabaka', hint: 'Kez', category: 'Mimari' },
  KAZ: { clue: 'Uzun boyunlu su kuşu', hint: 'Toprağı eşe', category: 'Doğa' },
  KEK: { clue: 'Fırınlanmış tatlı hamur işi', hint: 'Çay eşlikçisi', category: 'Gıda' },
  KEL: { clue: 'Saçı dökülmüş', hint: 'Saçsız', category: 'Genel' },
  KIŞ: { clue: 'En soğuk mevsim', hint: 'Kar zamanı', category: 'Doğa' },
  KIZ: { clue: 'Dişi çocuk', hint: 'Genç kadın', category: 'Yaşam' },
  KİL: { clue: 'Çömlek yapılan yumuşak toprak', hint: 'Seramik hammaddesi', category: 'Doğa' },
  KİM: { clue: 'Şahıs soru sözcüğü', hint: 'Hangi kişi', category: 'Dil' },
  KİR: { clue: 'Leke, pasaklılık', hint: 'Temiz karşıtı', category: 'Genel' },
  KOD: { clue: 'Şifre, yazılım dizisi', hint: 'Sembol sistemi', category: 'Teknoloji' },
  KOL: { clue: 'Omuzdan ele uzuv', hint: 'Bölüm, kanat', category: 'Anatomi' },
  KOR: { clue: 'İyice yanmış ateş közü', hint: 'Kızgın kömür', category: 'Genel' },
  KÖK: { clue: 'Bitkinin toprak altı kısmı', hint: 'Kelimenin aslı', category: 'Doğa' },
  KÖY: { clue: 'Küçük kırsal yerleşim', hint: 'Kentten küçük', category: 'Coğrafya' },
  KUM: { clue: 'İnce kıyılmış taş tanesi', hint: 'Sahil örtüsü', category: 'Doğa' },
  KUŞ: { clue: 'Kanatlı, tüylü hayvan', hint: 'Gökte uçar', category: 'Doğa' },
  KÜL: { clue: 'Yanma sonrası kalan toz', hint: 'Gri kalıntı', category: 'Genel' },
  KÜP: { clue: 'Altı eş kareli cisim', hint: 'Büyük toprak kap', category: 'Matematik' },
  LAF: { clue: 'Söz, lakırdı', hint: 'Konuşma', category: 'Dil' },
  LİG: { clue: 'Spor takımları kümesi', hint: 'Şampiyona', category: 'Spor' },
  MAÇ: { clue: 'Spor müsabakası', hint: 'Karşılaşma', category: 'Spor' },
  MAL: { clue: 'Mülk, eşya', hint: 'Ticari ürün', category: 'Ekonomi' },
  MAT: { clue: 'Parlak olmayan', hint: 'Satranç bitişi', category: 'Genel' },
  MOR: { clue: 'Kırmızı ile mavi karışımı renk', hint: 'Menekşe rengi', category: 'Sanat' },
  MUM: { clue: 'Fitilli aydınlatma aracı', hint: 'Balmumu ışığı', category: 'Yaşam' },
  MUZ: { clue: 'Sarı kabuklu tropik meyve', hint: 'Anamur meyvesi', category: 'Gıda' },
  NAL: { clue: 'At toynağına çakılan demir', hint: 'U biçimli', category: 'Yaşam' },
  NAR: { clue: 'Kırmızı taneli kış meyvesi', hint: 'Bereket simgesi', category: 'Gıda' },
  NAZ: { clue: 'Şımarıkça çekingenlik', hint: 'İşve', category: 'Duygu' },
  NEM: { clue: 'Havadaki su buharı', hint: 'Rutubet', category: 'Doğa' },
  NET: { clue: 'Açık, belirgin, kesin', hint: 'Kesintilerden sonraki', category: 'Genel' },
  NEY: { clue: 'Kamıştan üflemeli çalgı', hint: 'Tasavvuf müziği', category: 'Sanat' },
  NOT: { clue: 'Kısa yazılı hatırlatma', hint: 'Sınav puanı', category: 'Eğitim' },
  NUR: { clue: 'Parlak ışık, aydınlık', hint: 'İlâhî ışık', category: 'Kültür' },
  ODA: { clue: 'Evin bölünmüş yaşam alanı', hint: 'Kapılı bölüm', category: 'Mimari' },
  OKU: { clue: 'Yazılı metni anla', hint: 'Tahsil gör', category: 'Eğitim' },
  OVA: { clue: 'Çevresine göre alçak düzlük', hint: 'Verimli arazi', category: 'Coğrafya' },
  ÖDÜ: { clue: 'Karaciğer salgısı, safra', hint: 'Çok korku', category: 'Anatomi' },
  ÖLÜ: { clue: 'Canlılığını yitirmiş', hint: 'Diri karşıtı', category: 'Genel' },
  ÖRÜ: { clue: 'Duvar örme işi', hint: 'Bölme duvar', category: 'Mimari' },
  ÖZÜ: { clue: 'Bir şeyin asıl çekirdeği', hint: 'Ana madde', category: 'Genel' },
  PAS: { clue: 'Demir oksit tabakası', hint: 'Top aktarımı', category: 'Spor' },
  PAY: { clue: 'Hisse, bölüşülen parça', hint: 'Kesrin üst kısmı', category: 'Genel' },
  PEK: { clue: 'Çok, katı, sert', hint: 'Sağlam', category: 'Genel' },
  PİL: { clue: 'Kimyasal enerji kaynağı', hint: 'Batarya hücresi', category: 'Teknoloji' },
  PİS: { clue: 'Kirli, temiz olmayan', hint: 'Lekeli', category: 'Genel' },
  PUL: { clue: 'Mektuba yapıştırılan damga', hint: 'Balık örtüsü', category: 'Genel' },
  PUS: { clue: 'Hafif sis tabakası', hint: 'İnce duman', category: 'Doğa' },
  RAF: { clue: 'Kitap veya eşya koyma tahtası', hint: 'Dolap bölmesi', category: 'Mobilya' },
  RAY: { clue: 'Tren tekerleği yolu', hint: 'Demir şerit', category: 'Ulaşım' },
  ROL: { clue: 'Oyuncunun canlandırdığı kişi', hint: 'Görev', category: 'Sanat' },
  RUH: { clue: 'Canlılık özü, maneviyat', hint: 'Can', category: 'Kültür' },
  RUJ: { clue: 'Dudak boyası', hint: 'Makyaj malzemesi', category: 'Yaşam' },
  SAÇ: { clue: 'Baş derisi kılları', hint: 'Yassı demir levha', category: 'Anatomi' },
  SAF: { clue: 'Katışıksız, temiz', hint: 'Sıra, dizi', category: 'Genel' },
  SAĞ: { clue: 'Sol karşıtı yön', hint: 'Yaşayan, esen', category: 'Genel' },
  SAL: { clue: 'Sudaki düz taşıt', hint: 'Bağlı tomruklar', category: 'Ulaşım' },
  SAN: { clue: 'Ün, şöhret, unvan', hint: 'Sanmak eylemi', category: 'Genel' },
  SAZ: { clue: 'Telli halk çalgısı', hint: 'Bataklık kamışı', category: 'Sanat' },
  SEL: { clue: 'Taşkın akan yağmur suyu', hint: 'Doğal afet', category: 'Doğa' },
  SEN: { clue: 'İkinci tekil şahıs', hint: 'Karşındaki kişi', category: 'Dil' },
  SES: { clue: 'Kulağın duyduğu titreşim', hint: 'Sada', category: 'Bilim' },
  SET: { clue: 'Takım, dizi, engel', hint: 'Film çekim yeri', category: 'Genel' },
  SIR: { clue: 'Gizli tutulan bilgi', hint: 'Ayna arkası kaplama', category: 'Genel' },
  SİS: { clue: 'Yere yakın yoğun bulut', hint: 'Görüşü azaltır', category: 'Doğa' },
  SOL: { clue: 'Sağ karşıtı yön', hint: 'Müzik notası', category: 'Genel' },
  SON: { clue: 'Bitim, nihayet', hint: 'İlk karşıtı', category: 'Genel' },
  SOY: { clue: 'Aile kökeni, sülale', hint: 'Nesil', category: 'Toplum' },
  SÖZ: { clue: 'Kelam, vaat', hint: 'Söylenen cümle', category: 'Dil' },
  SUÇ: { clue: 'Yasalara aykırı eylem', hint: 'Kabahat', category: 'Hukuk' },
  SUR: { clue: 'Kale çevresi kalın duvar', hint: 'Hisar duvarı', category: 'Tarih' },
  SÜS: { clue: 'Bezek, dekoratif öge', hint: 'Ziynet', category: 'Sanat' },
  SÜT: { clue: 'Beyaz besin içeceği', hint: 'Yoğurt hammaddesi', category: 'Gıda' },
  ŞAH: { clue: 'Satrançta baş taş', hint: 'Eski hükümdar', category: 'Tarih' },
  ŞAL: { clue: 'Omuz örtüsü', hint: 'Dokuma atkı', category: 'Giyim' },
  ŞAN: { clue: 'Büyük ün, şeref', hint: 'Ses eğitimi', category: 'Sanat' },
  ŞEF: { clue: 'Orkestra veya mutfak başı', hint: 'Yönetici', category: 'Meslek' },
  ŞIK: { clue: 'Zarif, özenli giyinmiş', hint: 'Seçenek', category: 'Genel' },
  TAÇ: { clue: 'Başlık, hükümdar simgesi', hint: 'Çiçek yaprağı', category: 'Tarih' },
  TAK: { clue: 'Anıtsal kemer kapı', hint: 'Süs kemeri', category: 'Mimari' },
  TAM: { clue: 'Eksiksiz, bütün', hint: 'Yarım olmayan', category: 'Genel' },
  TAN: { clue: 'Güneş doğmadan önceki aydınlık', hint: 'Şafak vakti', category: 'Zaman' },
  TAR: { clue: 'Telli Kafkas çalgısı', hint: 'Uzun saplı çalgı', category: 'Sanat' },
  TAS: { clue: 'Derin metal kap', hint: 'Su tası', category: 'Yaşam' },
  TAŞ: { clue: 'Sert kaya parçası', hint: 'Oyun pulu', category: 'Doğa' },
  TAT: { clue: 'Lezzet, damak duyumu', hint: 'Çeşni', category: 'Gıda' },
  TAY: { clue: 'Genç at yavrusu', hint: 'Sıpa değil', category: 'Doğa' },
  TEK: { clue: 'Yalnız, eşsiz, bir', hint: 'Çift karşıtı', category: 'Genel' },
  TEL: { clue: 'İnce metal şerit', hint: 'Saç veya çalgı teli', category: 'Genel' },
  TEN: { clue: 'İnsan derisi, cilt', hint: 'Vücut yüzeyi', category: 'Anatomi' },
  TER: { clue: 'Deri gözeneklerinden çıkan sıvı', hint: 'Emek simgesi', category: 'Anatomi' },
  TEZ: { clue: 'Çabuk, hızlı', hint: 'Bilimsel sav', category: 'Eğitim' },
  TIP: { clue: 'Sağlık bilimi', hint: 'Hekimlik', category: 'Bilim' },
  TIR: { clue: 'Büyük yük kamyonu', hint: 'Uzun yol aracı', category: 'Ulaşım' },
  TOK: { clue: 'Aç olmayan, doymuş', hint: 'Kalın sesli', category: 'Genel' },
  TON: { clue: 'Bin kilogram, renk derecesi', hint: 'Ses perdesi', category: 'Ölçü' },
  TOP: { clue: 'Küresel oyun aracı', hint: 'Ağır ateşli silah', category: 'Spor' },
  TOZ: { clue: 'Çok ince tanecik yığını', hint: 'Pudra', category: 'Genel' },
  TUR: { clue: 'Gezi, dolaşım, yarış etabı', hint: 'Devir', category: 'Yaşam' },
  TUŞ: { clue: 'Basma düğmesi', hint: 'Güreşte yenme', category: 'Genel' },
  TUZ: { clue: 'Yemeklere tat veren mineral', hint: 'Sodyum klorür', category: 'Gıda' },
  TÜL: { clue: 'İnce, seyrek dokuma kumaş', hint: 'Perdelik', category: 'Tekstil' },
  TÜR: { clue: 'Çeşit, cins', hint: 'Biyolojik grup', category: 'Bilim' },
  TÜY: { clue: 'Kuş örtüsü, ince kıl', hint: 'Çok hafif', category: 'Doğa' },
  UÇA: { clue: 'Havada süzüle', hint: 'Uçmak fiili', category: 'Genel' },
  ULU: { clue: 'Çok büyük, yüce', hint: 'Saygın', category: 'Genel' },
  ÜST: { clue: 'Yukarı bölüm, alt karşıtı', hint: 'Zirve tarafı', category: 'Genel' },
  ÜTÜ: { clue: 'Giysi düzleştirme aracı', hint: 'Sıcak ev aleti', category: 'Yaşam' },
  ÜYE: { clue: 'Topluluk veya kurul parçası', hint: 'Azâ', category: 'Toplum' },
  VAN: { clue: 'Doğu Anadolu göl kenti', hint: 'Kedisi ünlü', category: 'Coğrafya' },
  VAR: { clue: 'Mevcut, yok karşıtı', hint: 'Bulunan', category: 'Genel' },
  YAD: { clue: 'Yabancı, el', hint: 'Anma', category: 'Dil' },
  YAĞ: { clue: 'Suda çözünmeyen besin maddesi', hint: 'Zeytin veya tereyağı', category: 'Gıda' },
  YAK: { clue: 'Tibet sığırı', hint: 'Ateşle tutuştur', category: 'Genel' },
  YAN: { clue: 'Kenar, taraf', hint: 'Profil', category: 'Genel' },
  YAR: { clue: 'Uçurum, sevgili', hint: 'Dik yar', category: 'Edebiyat' },
  YAS: { clue: 'Üzüntü dönemi, matem', hint: 'Kara gün', category: 'Duygu' },
  YAŞ: { clue: 'Islak, nemli', hint: 'Ömür yılı', category: 'Genel' },
  YAY: { clue: 'Ok fırlatma aracı', hint: 'Esnek sarmal', category: 'Genel' },
  YAZ: { clue: 'En sıcak mevsim', hint: 'Tatil mevsimi', category: 'Doğa' },
  YEL: { clue: 'Rüzgâr, esinti', hint: 'Hava akımı', category: 'Doğa' },
  YEM: { clue: 'Hayvan yiyeceği', hint: 'Olta tuzağı', category: 'Doğa' },
  YER: { clue: 'Mekân, zemin, yerküre', hint: 'Toprak', category: 'Coğrafya' },
  YIL: { clue: 'On iki aylık süre', hint: 'Sene', category: 'Zaman' },
  YOK: { clue: 'Mevcut olmayan', hint: 'Var karşıtı', category: 'Genel' },
  YOL: { clue: 'Gidiş geliş şeridi', hint: 'Güzergâh', category: 'Ulaşım' },
  YÖN: { clue: 'Cihet, istikamet', hint: 'Kuzey, güney gibi', category: 'Coğrafya' },
  YÜN: { clue: 'Koyun tüyü lifi', hint: 'Kazak ipliği', category: 'Tekstil' },
  YÜZ: { clue: 'Çehre, sayı değeri', hint: 'Suda ilerle', category: 'Genel' },
  ZAR: { clue: 'Altı yüzlü oyun küpü', hint: 'İnce tabaka', category: 'Oyun' },
  ZAT: { clue: 'Kişi, saygın kimse', hint: 'Şahıs', category: 'Dil' },
  ZIT: { clue: 'Karşıt, ters', hint: 'Çelişik', category: 'Dil' },
  ZİL: { clue: 'Uyarı sesi çıkaran araç', hint: 'Kapı çanı', category: 'Yaşam' },
  ZOR: { clue: 'Güç, çetin, kolay karşıtı', hint: 'Baskı', category: 'Genel' },
  ANKARA: { clue: 'Türkiye başkenti', hint: 'İç Anadolu ili', category: 'Coğrafya' },
  MİMAR: { clue: 'Yapı tasarlayan uzman', hint: 'Sinan mesleği', category: 'Meslek' },
  PUSULA: { clue: 'Yön gösteren iğneli araç', hint: 'Kuzeyi gösterir', category: 'Bilim' },
  DENİZ: { clue: 'Büyük tuzlu su kütlesi', hint: 'Okyanus kolu', category: 'Coğrafya' },
  KİTAP: { clue: 'Ciltli yazılı eser', hint: 'Okuma kaynağı', category: 'Edebiyat' },
  BİLİM: { clue: 'Deneysel düzenli bilgi', hint: 'İlim', category: 'Bilim' },
  ATOM: { clue: 'Maddenin en küçük yapı taşı', hint: 'Çekirdekli parçacık', category: 'Bilim' },
  EVREN: { clue: 'Bütün gök cisimleri bütünü', hint: 'Kâinat', category: 'Bilim' },
  DENEY: { clue: 'Bilimsel sınama işlemi', hint: 'Laboratuvar işi', category: 'Bilim' },
  ROMAN: { clue: 'Uzun kurmaca edebiyat eseri', hint: 'Hikâyeden uzun', category: 'Edebiyat' },
  ŞİİR: { clue: 'Dizelerle yazılan söz sanatı', hint: 'Manzum eser', category: 'Edebiyat' },
  MÜZİK: { clue: 'Ses ve ritim sanatı', hint: 'Ezgi sanatı', category: 'Sanat' },
  RESİM: { clue: 'Boya ile yapılan görsel sanat', hint: 'Tablo', category: 'Sanat' },
  SAHNE: { clue: 'Oyuncuların çıktığı platform', hint: 'Tiyatro alanı', category: 'Sanat' },
  ORMAN: { clue: 'Ağaçlarla kaplı geniş alan', hint: 'Doğa akciğeri', category: 'Doğa' },
  NEHİR: { clue: 'Büyük akarsu, ırmak', hint: 'Denize dökülür', category: 'Coğrafya' },
  BULUT: { clue: 'Gökteki su damlacığı kümesi', hint: 'Yağmur kaynağı', category: 'Doğa' },
  TOPRAK: { clue: 'Bitkilerin yetiştiği yer kabuğu', hint: 'Yeryüzü örtüsü', category: 'Doğa' },
  TARİH: { clue: 'Geçmiş olaylar bilimi', hint: 'Gün ay yıl kaydı', category: 'Tarih' },
  ANIT: { clue: 'Önemli kişi veya olay heykeli', hint: 'Abide', category: 'Tarih' },
  KALE: { clue: 'Savunma amaçlı surlu yapı', hint: 'Satranç taşı', category: 'Tarih' },
  MÜZE: { clue: 'Tarihi eserlerin sergilendiği yer', hint: 'Kültür kurumu', category: 'Kültür' },
  SANAT: { clue: 'Yaratıcı estetik anlatım', hint: 'Güzel sanatlar', category: 'Sanat' },
  SOFRA: { clue: 'Yemek yenen masa veya yer', hint: 'Bereket masası', category: 'Yaşam' },
  KAHVE: { clue: 'Kavrulmuş çekirdek içeceği', hint: 'Kırk yıl hatırlı', category: 'Gıda' },
  SABAH: { clue: 'Günün ilk saatleri', hint: 'Gündoğumu vakti', category: 'Zaman' },
  PAZAR: { clue: 'Haftanın son günü, çarşı', hint: 'Alışveriş yeri', category: 'Yaşam' },
  SEVGİ: { clue: 'İçten bağlılık duygusu', hint: 'Muhabbet', category: 'Duygu' },
  KOŞU: { clue: 'Hızlı yürüme sporu', hint: 'Atletizm dalı', category: 'Spor' },
  SAHA: { clue: 'Spor alanı, meydan', hint: 'Yeşil zemin', category: 'Spor' },
  TAKIM: { clue: 'Ortak amaçlı grup, set', hint: 'Ekip', category: 'Spor' },
  ZAFER: { clue: 'Yarış veya savaş başarısı', hint: 'Utku', category: 'Genel' },
  MİKROSKOP: { clue: 'Küçük cisimleri büyüten aygıt', hint: 'Laboratuvar merceği', category: 'Bilim' },
};

export function hashDateToSeed(dateStr: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) || 104729;
}

export function pickThemeForDate(dateStr: string, salt = 0): DailyThemePreset {
  const seed = hashDateToSeed(dateStr, salt);
  return DAILY_THEMES[seed % DAILY_THEMES.length];
}

export function buildFallbackClueForSlot(
  answer: string,
  category: string,
  direction: 'across' | 'down'
): { clue: string; hint: string; category: string } {
  const upper = answer.toLocaleUpperCase('tr-TR').trim();
  const known = QUICK_TURKISH_CLUES[upper];
  if (known) {
    return {
      clue: normalizeClueTerminology(known.clue),
      hint: normalizeClueTerminology(known.hint),
      category: known.category,
    };
  }
  const len = upper.length;
  const first = upper[0] || '';
  const last = upper[len - 1] || '';
  const dirText = direction === 'across' ? 'yatay' : 'dikey';
  return {
    clue: `${len} harfli Türkçe sözcük (${category})`,
    hint: `İlk harf "${first}", son harf "${last}" (${dirText})`,
    category: category || 'Genel Kültür',
  };
}

export function createDailyEditionForDate(
  date = getTodayIsoDate(),
  salt = 0
): DailyEdition {
  const now = new Date().toISOString();
  const preset = pickThemeForDate(date, salt);
  const seed = hashDateToSeed(date, salt);

  const generated = generateAndFillRandom12x12(preset.seedWords, seed, 5);
  const rawSlots = syncSlotsWithGrid(
    generated.grid,
    [],
    preset.theme,
    preset.seedWords
  );

  let usedAi = false;
  const slots: CrosswordSlot[] = rawSlots.map((slot) => {
    const fb = buildFallbackClueForSlot(slot.answer, preset.theme, slot.direction);
    if (QUICK_TURKISH_CLUES[slot.answer]) {
      usedAi = false;
    }
    return {
      ...slot,
      clue: fb.clue,
      hint: fb.hint,
      category: fb.category,
      difficulty: slot.length <= 3 ? 'Kolay' : slot.length >= 6 ? 'Zor' : 'Orta',
      status: 'onaylandi',
    };
  });

  const basePuzzle: DailyPuzzle = {
    id: `puz_${date.replace(/-/g, '')}_${salt}`,
    slotIndex: 1,
    title: 'Günlük 12×12 Kare Bulmaca',
    theme: preset.theme,
    tone: preset.tone,
    templateIndex: seed % 4,
    customWords: preset.seedWords,
    grid: generated.grid,
    slots,
  };

  // Pick a deterministic meaningful hidden sentence for Puzzle 2
  const secondPreview = buildSecondPuzzleData(basePuzzle);
  const pool = findExactHiddenSentences(secondPreview.gapCount, 24);
  if (pool.length > 0) {
    basePuzzle.hiddenSentence = pool[seed % pool.length];
  }

  return {
    id: `ed_${date.replace(/-/g, '')}_${salt}`,
    date,
    editionTitle: `Kare Bulmaca · ${formatTurkishDate(date)}`,
    createdAt: now,
    updatedAt: now,
    autoGenerated: true,
    clueSource: usedAi ? 'ai' : 'fallback',
    puzzles: [basePuzzle],
  };
}

export function editionNeedsAiClues(edition: DailyEdition): boolean {
  if (edition.clueSource === 'ai') return false;
  const p = edition.puzzles[0];
  if (!p || !p.slots.length) return false;
  return p.slots.some(
    (s) =>
      !s.clue.trim() ||
      /^\d+\s+harfli\s+Türkçe\s+sözcük/i.test(s.clue.trim())
  );
}

export function mergeAiCluesIntoEdition(
  edition: DailyEdition,
  clueMap: Map<
    string,
    {
      clue: string;
      hint: string;
      category: string;
      difficulty: 'Kolay' | 'Orta' | 'Zor';
    }
  >
): DailyEdition {
  if (clueMap.size === 0) return edition;
  return {
    ...edition,
    updatedAt: new Date().toISOString(),
    clueSource: 'ai',
    puzzles: edition.puzzles.map((puzzle) => ({
      ...puzzle,
      slots: puzzle.slots.map((slot) => {
        const aiClue = clueMap.get(slot.id);
        if (!aiClue) return slot;
        return {
          ...slot,
          clue: normalizeClueTerminology(aiClue.clue),
          hint: normalizeClueTerminology(aiClue.hint),
          category: aiClue.category || slot.category,
          difficulty: aiClue.difficulty || slot.difficulty,
          status: 'onaylandi',
        };
      }),
    })),
  };
}
