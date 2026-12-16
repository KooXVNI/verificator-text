# Verificator de text

Aplicație web pentru verificarea unui text științific (română sau engleză) înainte de trimiterea la revistă.

Un singur buton, **Verifică tot**, caută fiecare frază în OpenAlex, CORE, Europe PMC, Semantic Scholar și Wikipedia (după cuvinte-cheie și ca bucată exactă de 8 cuvinte), aduce textul integral al celor mai apropiate lucrări și arată rezultatele în trei file:

- **Plagiat:** fragmentele de 5+ cuvinte identice cu sursele, colorate după sursă. Citatele între ghilimele și bibliografia pot fi excluse.
- **Similitudine:** frazele reformulate prea aproape de o sursă (aceleași cuvinte de conținut și perechi de cuvinte, doar mutate).
- **Tipare AI:** semnalează cuvinte, formule și ritmuri de frază frecvente în textele generate de AI. Rezultatul e orientativ, nu o dovadă.

Textele nu se urcă pe niciun server: totul rulează în browser. Către bazele de date pleacă doar cuvinte-cheie și bucăți scurte din fraze. CORE, Europe PMC și Semantic Scholar trec printr-un intermediar Cloudflare (codul e în `cloudflare-worker.js`). Se pot adăuga opțional și surse proprii (PDF, .docx, .txt). Cheile API se păstrează doar în browserul utilizatorului.

Similitudinea nu înseamnă plagiat: citările corecte, termenii tehnici și denumirile științifice se potrivesc inevitabil.
