# DOKSANBES ATLAS — Masaüstü Sürümü

Kişisel maç analiz & tahmin merkezinin **PC'ye özel genişletilmiş sürümü**.
Mobil sürümün (doksanbes) veri şemasıyla tam uyumludur: yedekler iki yönlü taşınır.

## Özellikler

- **9 görünüm:** Panel · Maçlar · Takvim · Bahisler · Cüzdan · Etkinlik · İstatistik · Veri · Ayarlar
- **Panel:** KPI kartları, bakiye eğrisi (7/30/90 gün), aylık kâr/zarar grafiği, sonuç donut'ı, bugünün maçları, son bahisler
- **Maçlar:** split-view liste/detay, lig & durum filtreleri, tahmin sonuçlandırma (✓ ✗ − ○), favoriler, yayın durumu
- **Bahisler:** tek maç + **kombine kupon** (ayak ekleme, otomatik toplam oran), etiket filtresi, CSV
- **Cüzdan:** animasyonlu bakiye, para ekle/çek (canlı ipuçlu form), 30 günlük denge grafiği, hareket geçmişi
- **Etkinlik:** adım adım seri takibi — giriş ücreti yalnız 1. adımda görünür, admin ilerledikçe Toplam Kazanç yazılır
- **İstatistik:** genel, oran bandı, lig, tip, aylık kırılımlar
- **Veri:** JSON yedek (önizleme + onay), Excel uyumlu CSV (BOM + `;`), demo yeniden yükleme, sıfırlama, işlem kayıtları
- **Kısayollar:** `Ctrl+1..9` görünümler · `Ctrl+K` global arama · `Esc` kapat · `Ctrl+Enter` kaydet

## Giriş

| Kullanıcı | Şifre   |
| --------- | ------- |
| doksanbes | 414005  |

## Çalıştırma

Statik dosyalar — herhangi bir sunucudan:

```bash
python -m http.server 8020
# → http://localhost:8020
```

## Veri

- Veriler **yalnızca cihazda** tutulur (IndexedDB: `doksanbes-atlas`, şema v3).
- Mobil sürümle veri taşımak için **Veri → JSON Yedek İndir** ile dışa aktar,
  diğer sürümde **Geri Yükle** ile içe aktar.
- `./` yedeği mobil sürümle (`doksanbes`) karşılıklı taşınabilir.

## PWA

- `manifest.webmanifest` + `sw.js` (çevrimdışı önbellek: `doksanbes-atlas-v*`)
- Masaüstüne/kısayola eklenebilir; tema `#060b14`.

## Tasarım

"Obsidian" teması: grafit zemin, mor/çingene marka rengi, sert köşeler,
bulanıklı açılış animasyonları — mobil sürümün lacivert/zazmiran kimliğinden
bilinçli olarak farklıdır.
