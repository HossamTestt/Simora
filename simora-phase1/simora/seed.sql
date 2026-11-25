-- SIMORA sample data. Run AFTER schema.sql and phase1.sql.
-- Shipping fees below are PLACEHOLDERS: edit them to your real courier rates
-- (Phase 3 adds an admin screen; until then edit in Supabase Table Editor).
-- Sample products have no images. Real photos are uploaded via admin in Phase 2.

insert into shipping_zones (governorate_ar, governorate_en, fee, free_shipping_threshold, estimated_days_min, estimated_days_max) values
 ('القاهرة','Cairo',50,1500,1,3),('الجيزة','Giza',50,1500,1,3),('الإسكندرية','Alexandria',65,1500,2,4),
 ('القليوبية','Qalyubia',55,1500,2,4),('الدقهلية','Dakahlia',70,1500,2,5),('الشرقية','Sharqia',70,1500,2,5),
 ('الغربية','Gharbia',70,1500,2,5),('المنوفية','Monufia',70,1500,2,5),('كفر الشيخ','Kafr El Sheikh',70,1500,2,5),
 ('البحيرة','Beheira',70,1500,2,5),('دمياط','Damietta',70,1500,2,5),('بورسعيد','Port Said',75,1500,3,5),
 ('الإسماعيلية','Ismailia',75,1500,3,5),('السويس','Suez',75,1500,3,5),('الفيوم','Fayoum',75,1500,3,5),
 ('بني سويف','Beni Suef',80,1500,3,6),('المنيا','Minya',85,1500,3,6),('أسيوط','Assiut',90,1500,4,7),
 ('سوهاج','Sohag',90,1500,4,7),('قنا','Qena',95,1500,4,7),('الأقصر','Luxor',95,1500,4,7),
 ('أسوان','Aswan',100,1500,4,8),('البحر الأحمر','Red Sea',110,1500,4,8),('الوادي الجديد','New Valley',120,1500,5,9),
 ('مطروح','Matrouh',110,1500,4,8),('شمال سيناء','North Sinai',120,1500,5,9),('جنوب سيناء','South Sinai',120,1500,5,9);

insert into categories (slug, name_ar, name_en, gender, sort_order) values
 ('men-shirts','قمصان','Shirts','men',1),
 ('men-trousers','بناطيل','Trousers','men',2),
 ('women-dresses','فساتين','Dresses','women',3),
 ('women-tops','بلوزات','Tops','women',4),
 ('bags','حقائب','Bags','accessories',5),
 ('scarves','إيشاربات','Scarves','accessories',6);

insert into products (slug, category_id, name_ar, name_en, description_ar, description_en, price, sale_price, cost_price, is_featured, is_best_seller)
select v.slug, (select id from categories where slug = v.cat), v.name_ar, v.name_en, v.desc_ar, v.desc_en, v.price, v.sale, v.cost, v.feat, v.best
from (values
  ('linen-shirt-ivory','men-shirts','قميص كتان عاجي','Ivory Linen Shirt','قميص كتان خفيف بقصة مريحة.','Lightweight linen shirt with a relaxed cut.',850,null::numeric,320,true,false),
  ('tailored-trousers-black','men-trousers','بنطلون كلاسيك أسود','Tailored Black Trousers','بنطلون بقصة مستقيمة وقماش ناعم.','Straight-cut trousers in a soft drape fabric.',1100,899,420,false,true),
  ('satin-dress-sand','women-dresses','فستان ساتان رملي','Sand Satin Dress','فستان ساتان انسيابي بطول ميدي.','Fluid satin midi dress.',1650,null,700,true,true),
  ('knit-top-beige','women-tops','بلوزة تريكو بيج','Beige Knit Top','بلوزة تريكو ناعمة للاستخدام اليومي.','Soft knit top for everyday wear.',620,null,240,false,false),
  ('leather-tote-black','bags','حقيبة جلد أسود','Black Leather Tote','حقيبة يد جلد طبيعي بتصميم بسيط.','Minimal genuine leather tote.',1900,1590,850,true,false),
  ('silk-scarf-gold','scarves','إيشارب حرير ذهبي','Gold Silk Scarf','إيشارب حرير بلمسة ذهبية هادئة.','Silk scarf with a subtle gold tone.',480,null,150,false,true),
  ('oxford-shirt-white','men-shirts','قميص أكسفورد أبيض','White Oxford Shirt','قميص أكسفورد كلاسيك.','Classic oxford shirt.',780,null,290,false,true),
  ('wrap-dress-black','women-dresses','فستان راب أسود','Black Wrap Dress','فستان راب أنيق للمناسبات.','Elegant wrap dress for occasions.',1450,1190,600,false,false)
) as v(slug,cat,name_ar,name_en,desc_ar,desc_en,price,sale,cost,feat,best);

insert into product_variants (product_id, size, color, color_hex, sku, stock)
select p.id, s, c.name, c.hex, upper(p.slug) || '-' || s || '-' || c.name, 12
from products p
cross join lateral unnest(
  case when p.slug in ('leather-tote-black','silk-scarf-gold') then array['One size'] else array['S','M','L'] end
) as s
cross join (values ('Black','#111111'),('Ivory','#F3EEE3')) as c(name, hex);
