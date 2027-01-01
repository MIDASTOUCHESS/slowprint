// Dimensions (mm), solid volume and surface area from the corresponding HQ STL files.
const collectionModels = [
  {"id": "06", "category": "Biurko", "name": "Kolumny", "tone": "klein", "desc": "Trzy ryflowane kubki ustawione w trójkąt. Najwyższy z tyłu (128 mm), z przodu średni po lewej (90 mm) i niski po prawej (64 mm).", "size": [135.4, 142.4, 128.0], "cm3": 224.119, "mm2": 148140.74, "photo": "{{ASSET:scene-06.webp}}", "render": "{{ASSET:form-06.webp}}"},
  {"id": "09", "category": "Biżuteria", "name": "Muszla", "tone": "sakura", "desc": "Stożek na pierścionki i pofalowany brzeg, który zatrzyma drobne kolczyki.", "size": [144.2, 144.2, 73.0], "cm3": 83.222, "mm2": 46039.01, "photo": "{{ASSET:scene-09.webp}}", "render": "{{ASSET:form-09.webp}}"},
  {"id": "07c", "category": "Biurko", "name": "Plaster", "tone": "orange", "desc": "Wysoki kubek z wypukłą siatką sześciokątów. W sam raz na długie markery.", "size": [75.9, 75.9, 130.0], "cm3": 83.587, "mm2": 68557.95, "photo": "{{ASSET:scene-07c.webp}}", "render": "{{ASSET:form-07c.webp}}"},
  {"id": "05", "category": "Toaletka", "name": "Tarasy", "tone": "ivory", "desc": "Trzy ażurowe kieszenie. Pędzle schowaj z tyłu, z przodu zostaw miejsce na ulubioną pomadkę.", "size": [162.0, 150.4, 135.0], "cm3": 264.369, "mm2": 213599.12, "photo": "{{ASSET:scene-05.webp}}", "render": "{{ASSET:form-05.webp}}"},
  {"id": "01", "category": "Biżuteria", "name": "Orbita", "tone": "ivory", "desc": "Mała miseczka na kolczyki i podłużna tacka na zegarek lub klucze.", "size": [173.0, 86.0, 28.0], "cm3": 113.589, "mm2": 52029.45, "photo": "{{ASSET:scene-01.webp}}", "render": "{{ASSET:form-01.webp}}"},
  {"id": "02", "category": "Toaletka", "name": "Fala", "tone": "orange", "desc": "Miękka linia, sztywna forma. Falowany kubek zbierze pędzle i szczoteczki w jednym miejscu.", "size": [89.0, 82.2, 106.0], "cm3": 96.981, "mm2": 61675.53, "photo": "{{ASSET:scene-02.webp}}", "render": "{{ASSET:form-02.webp}}"},
  {"id": "03", "category": "Biurko", "name": "Poczta", "tone": "ivory", "desc": "Stopniowane przegrody na kartki, małe notesy i koperty. Od razu widzisz, co jest z tyłu.", "size": [174.0, 94.1, 105.0], "cm3": 231.32, "mm2": 130541.89, "photo": "{{ASSET:scene-03.webp}}", "render": "{{ASSET:form-03.webp}}"},
  {"id": "15", "category": "Biżuteria", "name": "Rondo", "tone": "lavender", "desc": "Sześć przegródek wokół okrągłego środka. Każda para kolczyków ma swoje miejsce.", "size": [166.0, 166.0, 32.0], "cm3": 124.197, "mm2": 101944.15, "photo": "{{ASSET:scene-15.webp}}", "render": "{{ASSET:form-15.webp}}"},
  {"id": "10b", "category": "Toaletka", "name": "Tulipan", "tone": "lavender", "desc": "Rozchylone płatki pomagają rozdzielić pędzle do makijażu.", "size": [98.1, 98.8, 117.0], "cm3": 80.554, "mm2": 66410.55, "photo": "{{ASSET:scene-10b.webp}}", "render": "{{ASSET:form-10b.webp}}"},
  {"id": "16", "category": "Biurko", "name": "Pracownia", "tone": "orange", "desc": "Dziewięć przegródek na flamastry, taśmy i spinacze. Niski przód ułatwia wyjmowanie drobiazgów.", "size": [204.0, 166.0, 143.0], "cm3": 367.444, "mm2": 283994.58, "photo": "{{ASSET:scene-16.webp}}", "render": "{{ASSET:form-16.webp}}"},
  {"id": "11", "category": "Biżuteria", "name": "Owal", "tone": "olive", "desc": "Podłużna tacka z niskim rantem na bransoletki, perfumy i zegarek.", "size": [216.0, 112.0, 24.0], "cm3": 99.567, "mm2": 68062.65, "photo": "{{ASSET:scene-11.webp}}", "render": "{{ASSET:form-11.webp}}"},
  {"id": "13", "category": "Toaletka", "name": "Paleta", "tone": "olive", "desc": "Trzy wąskie rzędy na pomadki i lakiery. Każda kieszeń ma 27 mm szerokości i 31 mm głębokości.", "size": [166.8, 93.6, 85.0], "cm3": 514.56, "mm2": 104788.07, "photo": "{{ASSET:scene-13.webp}}", "render": "{{ASSET:form-13.webp}}"}
];

const collectionTones = [
  ['ivory','Kość słoniowa','#EEE7D4'], ['orange','Słoneczna pomarańcz','#ED7334'],
  ['klein','Błękit Klein','#1729AB'], ['olive','Oliwkowa zieleń','#5A6D3D'],
  ['sakura','Różowy Sakura','#E684B4'], ['lavender','Lawendowy fiolet','#685BC7']
].map(([id,name,hex])=>({id,name,hex}));

// Existing SP1 files can still use black and white. Additional PLA tones are not PETG.
function availableColors(materialId) {
  return materialId === 'pla'
    ? [...CONFIG.printColors,...collectionTones.map(t=>t.id)]
    : CONFIG.printColors;
}

for (const model of collectionModels) {
  model.dimensions = model.size.join(' × ').replaceAll('.', ',') + ' mm';
  const price = priceForMaterial(printVolume(model.cm3, model.mm2), 'pla');
  model.variants = collectionTones.map(tone => ({
    id: 'sp-' + model.id + '-' + tone.id,
    name: model.name + ' · ' + tone.name,
    category: model.category, dimensions: model.dimensions, desc: model.desc,
    materialId: 'pla', materialLabel:'PLA Matte', colorId: tone.id, colorLabel: tone.name, price,
    catalogEnabled: price > 0 && model.size.every((edge,i)=>edge > 0 && edge <= CONFIG.bed[i])
  }));
  PRODUCTS.push(...model.variants);
}
