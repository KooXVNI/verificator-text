# Verificator de text

Aplicație web pentru verificarea unui text științific (română sau engleză) înainte de trimiterea la revistă.

- **Similitudine:** compară textul cu sursele încărcate (.docx, .pdf, .txt) și marchează fragmentele de 5+ cuvinte identice, plus frazele parafrazate prea aproape de sursă. Citatele între ghilimele și bibliografia pot fi excluse.
- **Literatură:** caută fraze din text în OpenAlex, CORE, Europe PMC, Semantic Scholar și Wikipedia, apoi compară textul cu rezumatele găsite și cu textul integral al celor mai apropiate lucrări open access. Bazele care nu acceptă cereri direct din browser trec printr-un intermediar Cloudflare (codul e în `cloudflare-worker.js`).
- **Tipare AI:** semnalează cuvinte, formule și ritmuri de frază frecvente în textele generate de AI. Rezultatul e orientativ, nu o dovadă.

Textele nu se urcă pe niciun server: totul rulează în browser. Fila Literatură trimite doar cuvinte-cheie din câteva fraze către bazele de date bifate. Cheile API se păstrează doar în browserul utilizatorului.

Similitudinea nu înseamnă plagiat: citările corecte, termenii tehnici și denumirile științifice se potrivesc inevitabil.
