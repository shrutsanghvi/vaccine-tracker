/* Immunization schedule — as per the clinic's IMMUNIZATION RECORD card (IAP-based schedule).
   at: offset from date of birth ({d}=days, {w}=weeks, {m}=months, {y}=years) — earliest age of the card's age group,
       with spacing between doses of the same vaccine (e.g. FLU-2 four weeks after FLU-1).
   maxDays: upper age limit (days) after which an un-given dose is no longer offered (null = no limit).
   skipIf: dose becomes "Not required" if any of these doses has been given (alternative schedules). */
const SCHEDULE = [
  // key      name                          Gujarati                                           age group        at       protects                                         route                                   dose              maxDays skipIf
  ['vitk',  'Vitamin K',                  'વિટામીન કે',                                         'At birth',      {d:0},   'Vitamin K deficiency bleeding',                 'Intra-muscular · Antero-lateral thigh', '1 mg',           30],
  ['bcg',   'BCG',                        'બી.સી.જી.',                                          '0–15 days',     {d:0},   'Tuberculosis',                                  'Intra-dermal · Left upper arm',         '0.1 ml',         365],
  ['opv0',  'OPV',                        'પોલિયો ટીપા',                                        '0–15 days',     {d:0},   'Polio',                                         'Oral',                                  '2 drops',        15],
  ['hepb0', 'Hep B-0',                    'ઝેરી કમળો',                                          '0–15 days',     {d:0},   'Hepatitis B',                                   'Intra-muscular · Antero-lateral thigh', '0.5 ml',         15],

  ['dhh1',  'DPT-1 + Hep B-1 + Hib-1',    'ત્રિગુણી + ઝેરી કમળો + મગજના તાવની રસી',               '6 weeks',       {w:6},   'Diphtheria, Pertussis, Tetanus, Hep B, Hib',    'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['ipv1',  'IPV-1',                      'ઇન્જેક્ટેબલ પોલીયો',                                   '6 weeks',       {w:6},   'Polio',                                         'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['rota1', 'ROTA-1',                     'ઝેરી ઝાડા',                                          '6 weeks',       {w:6},   'Rotavirus diarrhoea',                           'Oral',                                  'As per product', 240],
  ['pcv1',  'PCV-1',                      'ન્યુમોનિયા',                                          '6 weeks',       {w:6},   'Pneumococcal disease (pneumonia, meningitis)',  'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],

  ['dhh2',  'DPT-2 + Hep B-2 + Hib-2',    'ત્રિગુણી + ઝેરી કમળો + મગજના તાવની રસી',               '10 weeks',      {w:10},  'Diphtheria, Pertussis, Tetanus, Hep B, Hib',    'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['ipv2',  'IPV-2',                      'ઇન્જેક્ટેબલ પોલીયો',                                   '10 weeks',      {w:10},  'Polio',                                         'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['rota2', 'ROTA-2',                     'ઝેરી ઝાડા',                                          '10 weeks',      {w:10},  'Rotavirus diarrhoea',                           'Oral',                                  'As per product', 240],
  ['pcv2',  'PCV-2',                      'ન્યુમોનિયા',                                          '10 weeks',      {w:10},  'Pneumococcal disease (pneumonia, meningitis)',  'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],

  ['dhh3',  'DPT-3 + Hep B-3 + Hib-3',    'ત્રિગુણી + ઝેરી કમળો + મગજના તાવની રસી',               '14 weeks',      {w:14},  'Diphtheria, Pertussis, Tetanus, Hep B, Hib',    'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['ipv3',  'IPV-3',                      'ઇન્જેક્ટેબલ પોલીયો',                                   '14 weeks',      {w:14},  'Polio',                                         'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['rota3', 'ROTA-3',                     'ઝેરી ઝાડા',                                          '14 weeks',      {w:14},  'Rotavirus diarrhoea',                           'Oral',                                  'As per product', 240],
  ['pcv3',  'PCV-3',                      'ન્યુમોનિયા',                                          '14 weeks',      {w:14},  'Pneumococcal disease (pneumonia, meningitis)',  'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],

  ['flu1',  'FLU Vaccine-1',              'સીઝનલ ફ્લુ ની રસી',                                   '6–9 months',    {m:6},   'Seasonal influenza',                            'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['flu2',  'FLU Vaccine-2',              'સીઝનલ ફ્લુ ની રસી',                                   '6–9 months',    {m:7},   'Seasonal influenza',                            'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['tcv1',  'TCV-1',                      'ટાઇફોઇડની રસી',                                       '6–9 months',    {m:6},   'Typhoid fever',                                 'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],

  ['mmr1',  'MMR-1 + OPV',                'ઓરી, ગાલપચોળીયું, રુબેલા + પોલિયો ટીપા',               '9–12 months',   {m:9},   'Measles, Mumps, Rubella + Polio',               'Sub-cutaneous · Right upper arm + Oral', '0.5 ml + 2 drops', null],
  ['mcv1',  'MCV-1',                      'મેનીંગોકોકલ રસી',                                     '9–12 months',   {m:9},   'Meningococcal disease',                         'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null, ['mcvs']],

  ['hepa1', 'Hep A-1',                    'ચેપી કમળો',                                          '12–15 months',  {m:12},  'Hepatitis A',                                   'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['mcv2',  'MCV-2',                      'મેનીંગોકોકલ રસી',                                     '12–15 months',  {m:12},  'Meningococcal disease',                         'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null, ['mcvs']],
  ['je1',   'JE-1',                       'જાપાનીઝ વાઇરસ',                                       '12–15 months',  {m:12},  'Japanese Encephalitis',                         'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['je2',   'JE-2',                       'જાપાનીઝ વાઇરસ',                                       '12–15 months',  {m:13},  'Japanese Encephalitis',                         'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],

  ['pcvb',  'PCV Booster',                'ન્યુમોનિયા બુસ્ટર',                                    '15–18 months',  {m:15},  'Pneumococcal disease (pneumonia, meningitis)',  'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['mmr2',  'MMR-2',                      'ઓરી, ગાલપચોળીયું, રુબેલા',                              '15–18 months',  {m:15},  'Measles, Mumps, Rubella',                       'Sub-cutaneous · Right upper arm',       '0.5 ml',         null],
  ['var1',  'Varicella-1',                'અછબડા',                                              '15–18 months',  {m:15},  'Chickenpox',                                    'Sub-cutaneous · Left upper arm',        '0.5 ml',         null],

  ['dtpb1', 'DTP + IPV + Hib (Booster 1)', 'ત્રિગુણી + ઇન્જેક્ટેબલ પોલીયો + મગજનો તાવ',            '18–24 months',  {m:18},  'Diphtheria, Tetanus, Pertussis, Polio, Hib',    'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['hepa2', 'Hep A-2',                    'ચેપી કમળો',                                          '18–24 months',  {m:18},  'Hepatitis A',                                   'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['var2',  'Varicella-2',                'અછબડા',                                              '18–24 months',  {m:18},  'Chickenpox',                                    'Sub-cutaneous · Left upper arm',        '0.5 ml',         null],

  ['tcv2',  'TCV-2',                      'ટાઇફોઇડની રસી',                                       'After 2 years', {m:24},  'Typhoid fever',                                 'Intra-muscular · Deltoid',              '0.5 ml',         null],
  ['mcvs',  'MCV (Single dose)',          'મેનીંગોકોકલ રસી',                                     'After 2 years', {m:24},  'Meningococcal disease (if MCV-1/2 not given)',  'Intra-muscular · Deltoid',              '0.5 ml',         null, ['mcv1']],

  ['dtpb2', 'DTP + IPV (Booster 2)',      'ત્રિગુણી + ઇન્જેક્ટેબલ પોલીયો',                         '4–6 years',     {y:4},   'Diphtheria, Tetanus, Pertussis, Polio',         'Intra-muscular · Deltoid',              '0.5 ml',         null],
  ['mmr3',  'MMR-3',                      'ઓરી, ગાલપચોળીયું, રુબેલા',                              '4–6 years',     {y:4},   'Measles, Mumps, Rubella',                       'Sub-cutaneous · Right upper arm',       '0.5 ml',         null],

  ['tdap',  'Tdap',                       'ત્રિગુણી',                                            '10–12 years',   {y:10},  'Tetanus, Diphtheria, Pertussis',                'Intra-muscular · Deltoid',              '0.5 ml',         null],
  ['hpv1',  'HPV-1',                      'ગર્ભાશયના કેન્સરની રસી',                                '10–12 years',   {m:120}, 'Human papillomavirus (cervical cancer)',        'Intra-muscular · Deltoid',              '0.5 ml',         null],
  ['hpv2',  'HPV-2',                      'ગર્ભાશયના કેન્સરની રસી',                                '10–12 years',   {m:126}, 'Human papillomavirus (cervical cancer)',        'Intra-muscular · Deltoid',              '0.5 ml',         null],
  ['hpv3',  'HPV-3',                      'ગર્ભાશયના કેન્સરની રસી',                                '10–12 years',   {m:126}, 'Human papillomavirus (cervical cancer)',        'Intra-muscular · Deltoid',              '0.5 ml',         null],

  ['flu3',  'FLU Vaccine-3',              'સીઝનલ ફ્લુ ની રસી (દર વર્ષે)',                          'Other · Annual flu', {m:18}, 'Seasonal influenza (yearly)',                'Intra-muscular · Antero-lateral thigh', '0.5 ml',         null],
  ['flu4',  'FLU Vaccine-4',              'સીઝનલ ફ્લુ ની રસી (દર વર્ષે)',                          'Other · Annual flu', {m:30}, 'Seasonal influenza (yearly)',                'Intra-muscular · Deltoid',              '0.5 ml',         null],
  ['flu5',  'FLU Vaccine-5',              'સીઝનલ ફ્લુ ની રસી (દર વર્ષે)',                          'Other · Annual flu', {m:42}, 'Seasonal influenza (yearly)',                'Intra-muscular · Deltoid',              '0.5 ml',         null],
  ['flu6',  'FLU Vaccine-6',              'સીઝનલ ફ્લુ ની રસી (દર વર્ષે)',                          'Other · Annual flu', {m:54}, 'Seasonal influenza (yearly)',                'Intra-muscular · Deltoid',              '0.5 ml',         null],
].map(([key, name, gu, age, at, protects, route, dose, maxDays, skipIf]) => ({ key, name, gu, age, at, protects, route, dose, maxDays, skipIf: skipIf || [] }));

/* HPV is age-dependent (calculated in app.js → customDue):
   HPV-1 given at 9–14 years  → 2 doses: 0 and 6 months (HPV-3 not required)
   HPV-1 given at ≥15 years   → 3 doses: 0, 1 and 6 months */
const HPV_TWO_DOSE_BEFORE_YEARS = 15;
Object.assign(SCHEDULE.find(v => v.key === 'hpv1'), { dueText: '10 yr (9–14 y: 2-dose schedule; ≥15 y: 3-dose)' });
Object.assign(SCHEDULE.find(v => v.key === 'hpv2'), { dueText: '9–14 y: 6 mo after HPV-1 · ≥15 y: 1 mo after HPV-1' });
Object.assign(SCHEDULE.find(v => v.key === 'hpv3'), { dueText: 'Only if HPV-1 at ≥15 y: 6 mo after HPV-1' });
