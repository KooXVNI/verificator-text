# Verificator de text

Aplicație web pentru verificarea unui text științific (română sau engleză) înainte de trimiterea la revistă.

- **Similitudine:** compară textul cu sursele încărcate (.docx, .pdf, .txt) și marchează fragmentele de 5+ cuvinte identice, plus frazele parafrazate prea aproape de sursă. Citatele între ghilimele și bibliografia pot fi excluse.
- **Literatură:** caută fraze din text în OpenAlex, CORE, Europe PMC, Semantic Scholar și Wikipedia, apoi compară textul cu rezumatele găsite și cu textul integral al celor mai apropiate lucrări open access. Bazele care nu acceptă cereri direct din browser trec printr-un intermediar Cloudflare (codul e în `cloudflare-worker.js`).
- **Tipare AI:** semnalează cuvinte, formule și ritmuri de frază frecvente în textele generate de AI. Rezultatul e orientativ, nu o dovadă.

Textele nu se urcă pe niciun server: totul rulează în browser. Fila Literatură trimite doar cuvinte-cheie din câteva fraze către bazele de date bifate. Cheile API se păstrează doar în browserul utilizatorului.

Similitudinea nu înseamnă plagiat: citările corecte, termenii tehnici și denumirile științifice se potrivesc inevitabil.

## Biblioteca de reviste românești

Multe reviste românești de specialitate nu apar (sau apar incomplet) în bazele internaționale. Programul din `biblioteca/` parcurge arhivele lor publice, citește fiecare PDF o singură dată și păstrează doar titlul, autorii, anul, linkul și cuvintele caracteristice, nu textul lucrărilor. La verificare, aplicația alege lucrările apropiate de text și le descarcă de pe site-ul revistei, prin intermediar, ca să le compare integral.

Reviste: USAMV București (seriile A, B, C, D, E, F), Bulletin USAMV Cluj-Napoca (Horticulture, Agriculture), Analele Universității din Craiova (Horticultură), Lucrări Științifice USV Iași (Horticultură, Agronomie), Lucrări Științifice ICDP Pitești-Mărăcineni, Research Journal of Agricultural Science și Journal of Horticulture, Forestry and Biotechnology (Timișoara), Analele Universității din Oradea (Protecția Mediului), Romanian Journal for Plant Protection (ICDPP București), Acta Horti Botanici Bucurestiensis, Hop and Medicinal Plants (Cluj), Romanian Biotechnological Letters, Annals. Food Science and Technology (Târgoviște), Bulgarian Journal of Agricultural Science. Revistele internaționale gratuite care sunt deja în OpenAlex, DOAJ, CORE sau Europe PMC (Horticulturae, HortScience, Folia Horticulturae, Notulae Botanicae, Horticultural Science etc.) sunt găsite direct de aplicație, fără bibliotecă.

Colectarea rulează automat pe GitHub Actions pe 15 și în ultima zi a fiecărei luni (`.github/workflows/biblioteca.yml`); rezultatul e în `biblioteca-index/index.json`, iar starea ultimei rulări în `biblioteca/raport.json`.
