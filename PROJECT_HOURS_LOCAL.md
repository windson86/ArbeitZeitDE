# Lokalni test projektnih izvještaja i odobravanja sati

Lokalne probe koriste odvojene emulatore i projekt demo-werkregie-hours. Produkcijsko odobravanje radi samo unutar Fiktiva Energo. Excel izvoz je u detalju projekta za uloge s ovlasti ispisa.

1. Pokreni Firebase emulatore za Auth, RTDB i Functions (Java 21+, Node 22): `firebase emulators:start --only auth,database,functions --project demo-werkregie-hours --config firebase.credentials.dev.json`.
2. U drugom terminalu pokreni `node tools/project-hours-demo.mjs`, pa `node dev-server.js` ako pregled već nije pokrenut.
3. Otvori `http://127.0.0.1:8765/?localApprovals=1`. U svim testnim računima lozinka je `LocalFixture-Only!42`. Računi: `lead@hours.invalid` i `lead2@hours.invalid` (grupovođe), `manager@hours.invalid` (voditelj), `supervisor@hours.invalid` (završna potvrda) i `director@hours.invalid` (izvoz). Za datum koristi početak testnog tjedna iz izlaza skripte.
4. Odaberi München - test. Tjedni izvoz uključuje dolazak, odlazak, pauze i neto zbrojeve. Mjesečni ima dane gore, imena desno i broj neto sati u svakoj ćeliji. Otvoreni zapisi se ne izvoze kao dovršeni. Za provjeru izvoza nakon ispravka upotrijebi testni način s emulatorom.
5. Opcionalno pokreni `node tools/project-hours-demo.mjs --smoke`. Ta provjera poništava samo prethodna sintetička odobrenja za testni projekt i tjedan, prolazi cijeli tijek te ostavlja testni tjedan potvrđen. Za ponovni ručni test od početka upotrijebi `node tools/project-hours-demo.mjs --reset-approvals`.

Pravila tijeka: grupovođa šalje samo svoju grupu. Voditelj dodijeljen projektu odobrava ili vraća sate. Viša, ovlaštena uloga potvrđuje projekt kad su sve grupe s evidentiranim satima odobrene. Zahtjev za ispravak s razlogom ne mijenja izvorni START/STOP; odobreni prijedlog postaje primjenjiv u izvještaju i vraća samo pogođenu grupu i završnu potvrdu na ponovno odobrenje. Radnici bez grupe i otvorene smjene moraju se riješiti prije završne potvrde.

Korisnicki unos sluzbenih podataka svake firme je zaseban korak. Nepoznata polja u izvjestaju ostaju prazna. Lokalni testni racuni ne vrijede na produkciji.
