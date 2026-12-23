-- Fictional sample data for development and testing (issue #10).
-- Do NOT run in production. Requires migration 016. Safe to run more than once.

INSERT INTO patent_domains (name, slug, description) VALUES
  ('Space', 'space', 'Fırlatma sistemleri, uydular ve uzay araçları'),
  ('Autonomous Driving', 'autonomous-driving', 'Otonom sürüş algılama, planlama ve kontrol')
ON CONFLICT DO NOTHING;

INSERT INTO patent_companies (name, slug, summary, roadmap_content) VALUES
  ('Örnek Uzay A.Ş.', 'ornek-uzay-a-s', 'Örnek kayıt: yeniden kullanılabilir fırlatma araçları',
   E'## Teknik yol haritası\n\nBu metin **örnek veridir**.\n\n- Yeniden kullanılabilir birinci kademe\n- Dikey iniş kontrolü\n\nİdeal roket denklemi: $\\Delta v = v_e \\ln\\frac{m_0}{m_f}$'),
  ('Örnek Otonom Ltd.', 'ornek-otonom-ltd', 'Örnek kayıt: sensör füzyonu ve planlama',
   E'## Teknik yol haritası\n\nBu metin **örnek veridir**.\n\n1. Lidar ve kamera füzyonu\n2. Davranış tahmini')
ON CONFLICT DO NOTHING;

INSERT INTO company_domains (company_id, domain_id)
SELECT c.id, d.id FROM patent_companies c JOIN patent_domains d
  ON (c.slug, d.slug) IN (('ornek-uzay-a-s', 'space'), ('ornek-otonom-ltd', 'autonomous-driving'))
ON CONFLICT DO NOTHING;

INSERT INTO patent_subdomains (company_id, domain_id, name)
SELECT cd.company_id, cd.domain_id, s.name
FROM (VALUES ('ornek-uzay-a-s', 'İniş Sistemleri'), ('ornek-uzay-a-s', 'İtki'),
             ('ornek-otonom-ltd', 'Algılama')) AS s(slug, name)
JOIN patent_companies c ON c.slug = s.slug
JOIN company_domains cd ON cd.company_id = c.id
ON CONFLICT DO NOTHING;

INSERT INTO patents (company_id, domain_id, subdomain_id, title, patent_number, abstract, publication_date)
SELECT s.company_id, s.domain_id, s.id, p.title, p.number, 'Örnek özet metni.', p.published::date
FROM (VALUES
  ('İniş Sistemleri', 'Örnek: dikey iniş için kılavuzluk yöntemi', 'ORNEK-0001', '2024-03-12'),
  ('İtki',            'Örnek: kademeli yanma çevrimi',             'ORNEK-0002', '2023-07-04'),
  ('Algılama',        'Örnek: çok sensörlü nesne takibi',          'ORNEK-0003', '2025-01-21')
) AS p(subdomain, title, number, published)
JOIN patent_subdomains s ON s.name = p.subdomain
JOIN patent_companies c ON c.id = s.company_id AND c.slug LIKE 'ornek-%'
ON CONFLICT DO NOTHING;
