/* India National Immunization Schedule (Universal Immunization Programme, MoHFW)
   at: offset from date of birth  ({d}=days, {w}=weeks, {m}=months, {y}=years)
   maxDays: upper age limit (in days) after which the dose should no longer be given */
const SCHEDULE = [
  // At birth
  ['bcg',   'BCG',                      'At birth',  {d:0},  'Tuberculosis',                                   'Intra-dermal · Left upper arm', 365],
  ['opv0',  'OPV-0',                    'At birth',  {d:0},  'Polio',                                          'Oral · 2 drops', 15],
  ['hepb0', 'Hepatitis B (Birth dose)', 'At birth',  {d:0},  'Hepatitis B',                                    'Intra-muscular · Antero-lateral thigh', 1],
  // 6 weeks
  ['opv1',  'OPV-1',                    '6 weeks',   {w:6},  'Polio',                                          'Oral · 2 drops', 1825],
  ['penta1','Pentavalent-1',            '6 weeks',   {w:6},  'Diphtheria, Pertussis, Tetanus, Hep B, Hib',     'Intra-muscular · Antero-lateral thigh', 365],
  ['rota1', 'Rotavirus-1',              '6 weeks',   {w:6},  'Rotavirus diarrhoea',                            'Oral · 5 drops', 365],
  ['fipv1', 'fIPV-1',                   '6 weeks',   {w:6},  'Polio',                                          'Intra-dermal · Right upper arm', null],
  ['pcv1',  'PCV-1',                    '6 weeks',   {w:6},  'Pneumococcal pneumonia',                         'Intra-muscular · Antero-lateral thigh', 365],
  // 10 weeks
  ['opv2',  'OPV-2',                    '10 weeks',  {w:10}, 'Polio',                                          'Oral · 2 drops', 1825],
  ['penta2','Pentavalent-2',            '10 weeks',  {w:10}, 'Diphtheria, Pertussis, Tetanus, Hep B, Hib',     'Intra-muscular · Antero-lateral thigh', 365],
  ['rota2', 'Rotavirus-2',              '10 weeks',  {w:10}, 'Rotavirus diarrhoea',                            'Oral · 5 drops', 365],
  // 14 weeks
  ['opv3',  'OPV-3',                    '14 weeks',  {w:14}, 'Polio',                                          'Oral · 2 drops', 1825],
  ['penta3','Pentavalent-3',            '14 weeks',  {w:14}, 'Diphtheria, Pertussis, Tetanus, Hep B, Hib',     'Intra-muscular · Antero-lateral thigh', 365],
  ['rota3', 'Rotavirus-3',              '14 weeks',  {w:14}, 'Rotavirus diarrhoea',                            'Oral · 5 drops', 365],
  ['fipv2', 'fIPV-2',                   '14 weeks',  {w:14}, 'Polio',                                          'Intra-dermal · Right upper arm', null],
  ['pcv2',  'PCV-2',                    '14 weeks',  {w:14}, 'Pneumococcal pneumonia',                         'Intra-muscular · Antero-lateral thigh', 365],
  // 9 months
  ['mr1',   'MR-1',                     '9 months',  {m:9},  'Measles, Rubella',                               'Sub-cutaneous · Right upper arm', 1825],
  ['je1',   'JE-1',                     '9 months',  {m:9},  'Japanese Encephalitis (endemic districts)',      'Sub-cutaneous · Left upper arm', 5475],
  ['pcvb',  'PCV Booster',              '9 months',  {m:9},  'Pneumococcal pneumonia',                         'Intra-muscular · Antero-lateral thigh', 730],
  ['fipv3', 'fIPV-3',                   '9 months',  {m:9},  'Polio',                                          'Intra-dermal · Right upper arm', null],
  ['vita1', 'Vitamin A (1st dose)',     '9 months',  {m:9},  'Vitamin A deficiency',                           'Oral · 1 ml (1 lakh IU)', 1825],
  // 16–24 months
  ['mr2',   'MR-2',                     '16–24 months', {m:16}, 'Measles, Rubella',                            'Sub-cutaneous · Right upper arm', 1825],
  ['je2',   'JE-2',                     '16–24 months', {m:16}, 'Japanese Encephalitis (endemic districts)',   'Sub-cutaneous · Left upper arm', 5475],
  ['dptb1', 'DPT Booster-1',            '16–24 months', {m:16}, 'Diphtheria, Pertussis, Tetanus',              'Intra-muscular · Antero-lateral thigh', 2555],
  ['opvb',  'OPV Booster',              '16–24 months', {m:16}, 'Polio',                                       'Oral · 2 drops', 1825],
  ['vita2', 'Vitamin A (2nd dose)',     '16–24 months', {m:16}, 'Vitamin A deficiency',                        'Oral · 2 ml (2 lakh IU)', 1825],
  // Vitamin A every 6 months till 5 years
  ['vita3', 'Vitamin A (3rd dose)',     '22 months – 5 years', {m:22}, 'Vitamin A deficiency',                 'Oral · 2 ml (2 lakh IU)', 1825],
  ['vita4', 'Vitamin A (4th dose)',     '22 months – 5 years', {m:28}, 'Vitamin A deficiency',                 'Oral · 2 ml (2 lakh IU)', 1825],
  ['vita5', 'Vitamin A (5th dose)',     '22 months – 5 years', {m:34}, 'Vitamin A deficiency',                 'Oral · 2 ml (2 lakh IU)', 1825],
  ['vita6', 'Vitamin A (6th dose)',     '22 months – 5 years', {m:40}, 'Vitamin A deficiency',                 'Oral · 2 ml (2 lakh IU)', 1825],
  ['vita7', 'Vitamin A (7th dose)',     '22 months – 5 years', {m:46}, 'Vitamin A deficiency',                 'Oral · 2 ml (2 lakh IU)', 1825],
  ['vita8', 'Vitamin A (8th dose)',     '22 months – 5 years', {m:52}, 'Vitamin A deficiency',                 'Oral · 2 ml (2 lakh IU)', 1825],
  ['vita9', 'Vitamin A (9th dose)',     '22 months – 5 years', {m:58}, 'Vitamin A deficiency',                 'Oral · 2 ml (2 lakh IU)', 1825],
  // School age
  ['dptb2', 'DPT Booster-2',            '5–6 years', {y:5},  'Diphtheria, Pertussis, Tetanus',                 'Intra-muscular · Upper arm', 2555],
  ['td10',  'Td (10 years)',            '10 years',  {y:10}, 'Tetanus, Diphtheria',                            'Intra-muscular · Upper arm', null],
  ['td16',  'Td (16 years)',            '16 years',  {y:16}, 'Tetanus, Diphtheria',                            'Intra-muscular · Upper arm', null],
].map(([key, name, age, at, protects, route, maxDays]) => ({ key, name, age, at, protects, route, maxDays }));
