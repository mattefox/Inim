# INIM Prime per Home Assistant (Modbus TCP)

Integrazione personalizzata che legge da una centrale **INIM Prime** (tramite gateway/modulo Modbus TCP, guida *Modbus PRIME v3.00*) lo stato di **settori** e **zone**, interrogando solo quelli che scegli tu. Include una card Lovelace con le zone colorate per stato.

> **Versione della mappa Modbus.** L'integrazione usa la mappa della guida **PRIME v5.00**. Rispetto alla v3.00 sono cambiati gli indirizzi di zone D, uscite, uscite speciali, guasti e relative coil, e il massimo di zone/uscite è 1505. Per centrali/gateway con la vecchia mappa (v3.00) serve la versione precedente dell'integrazione.

## Installazione

1. Copia la cartella `custom_components/inim_prime` nella cartella `config/custom_components/` di Home Assistant.
2. Riavvia Home Assistant.
3. **Impostazioni → Dispositivi e servizi → Aggiungi integrazione → INIM Prime**: inserisci IP, porta (502) e ID unità Modbus (di norma 1).
4. Apri **Configura** sull'integrazione per scegliere cosa interrogare.

## Scelta delle entità da interrogare

Nelle opzioni indichi numeri e intervalli separati da virgola:

| Campo | Esempio | Note |
|---|---|---|
| Settori | `1-4` | da 1 a 30 |
| Zone | `1-24, 30, 41-48` | da 1 a 1505 (registri 150–1654) |
| Zone «D» | `1-8` | registri 1700–3204, opzionale |
| Uscite | `1-4, 9` | da 1 a 1505 (stato nei registri 3300–4804) |
| Uscite speciali | RELAY, OC1, OC2, AUX1, AUX2 | stato nel registro 4900 |
| Nomi personalizzati | `z1=Ingresso` / `p1=Casa` / `d3=Garage` | una riga per entità |
| Intervallo di aggiornamento | `5` s | |
| Offset indirizzi | `0` | vedi sotto |

Spuntando **«Rileva automaticamente»** e confermando, l'integrazione fa una scansione una tantum della centrale e precompila settori, zone e uscite *configurati* (bit «No conf» a zero). Puoi poi togliere quelli che non ti servono e salvare.

Le letture sono raggruppate in blocchi contigui (max 100 registri per richiesta), quindi interrogare 40 zone vicine costa una sola richiesta Modbus. Cambiando le opzioni l'integrazione si ricarica e rimuove le entità non più selezionate.

## Entità create

* `sensor.inim_prime_settore_N` — stato: `disarmed`, `away`, `stay`, `instant`, `alarm`, `not_configured`. Attributi: `alarm`, `tamper`, `ready`, `alarm_memory`, `tamper_memory`, `away`, `stay`, `instant`, `disarmed`, `no_conf`, `raw`.
* `sensor.inim_prime_zona_N` — stato: `ready`, `not_ready`, `bypassed`, `alarm`, `tamper`, `alarm_memory`, `tamper_memory`, `not_configured`. Attributi: `alarm`, `tamper`, `ready`, `alarm_memory`, `tamper_memory`, `bypassed`, `no_conf`, `raw`.

Priorità dello stato zona: non configurata › esclusa › allarme › manomissione › memoria allarme › memoria manomissione › pronta › non pronta. Una zona esclusa viene quindi mostrata sempre come «esclusa», anche se aperta o in allarme (le memorie restano visibili negli attributi).

**Logica dell'allarme.** Il bit «allarme» della centrale indica solo che la zona è violata, quindi l'integrazione decide da sola quando è un vero allarme:

* **impianto disinserito**: una zona aperta è sempre «non pronta», mai «allarme»;
* **impianto inserito** (almeno uno dei settori abilitati è inserito): la zona che passa da pronta a non pronta va in «allarme» e ci resta fino al disinserimento;
* **al disinserimento** le zone in allarme passano a «memoria allarme» e ci restano fino al **Reset** del settore (o a un nuovo inserimento). Resta valida anche la memoria allarme segnalata dalla centrale.

Poiché la mappa Modbus non indica a quale settore appartenga una zona, l'impianto è considerato «inserito» se lo è almeno uno dei settori abilitati: abilita quindi i settori che ti interessano. La memoria è tenuta da Home Assistant: dopo un riavvio resta solo quella segnalata dalla centrale.

## Card Lovelace

La card viene caricata automaticamente dall'integrazione (nessuna risorsa da aggiungere; dopo il primo avvio fai un refresh forzato del browser). Aggiungila dall'editor dashboard cercando **«INIM Prime - Zone»**, oppure in YAML:

```yaml
type: custom:inim-prime-zones-card
title: Zone
columns: 6           # numero MASSIMO di colonne: su smartphone se ne adattano da sole
show_name: true
show_state: true     # stato scritto a parole (Pronta, Non pronta, Esclusa…)
show_legend: false
# entities:          # facoltativo: se omesso mostra tutte le zone INIM abilitate
#   - sensor.inim_prime_zona_1
#   - sensor.inim_prime_zona_2
```

Colori: **verde** pronta · **grigio** non pronta · **righe oblique grigie su sfondo trasparente** esclusa (per distinguerla dalla zona non configurata, tratteggiata e vuota) · **rosso** allarme (e manomissione) · **rosso lampeggiante** memoria allarme (e memoria manomissione). Lo stato è sempre scritto anche a parole. Un tocco su una zona apre la conferma di esclusione/reinserimento.

### Icone del tipo di zona

La centrale non comunica che tipo di sensore è collegato a ogni zona, quindi il tipo si assegna a mano. Dopo aver salvato le opzioni principali compare una seconda schermata **«Tipo delle zone»**, con un campo per ogni tipo: scrivi i numeri delle zone (ad esempio `1, 4, 7-9`). Tipi disponibili: volumetrico, contatto finestra, contatto porta, portone/basculante garage, barriera/sensore esterno, fumo, gas, allagamento, vibrazione/rottura vetro, panico, tecnico. Una zona può avere un solo tipo; le zone senza tipo non mostrano icona.

Il tipo è esposto nell'attributo `zone_type` del sensore della zona e le card zone mostrano l'icona accanto al nome. Finestre, porte e garage cambiano icona (aperto/chiuso) quando la zona è aperta o in allarme. L'opzione «Icona del tipo di sensore» nell'editor delle card le nasconde. Il tipo si applica alle zone principali, non alle zone «D».

### Layout pensato per lo smartphone

Le card sono progettate per essere lette su un telefono: caratteri da 14 a 20 px (i nomi sono a 16 px), aree toccabili di almeno 46 px e griglie che si adattano alla larghezza (due tessere per riga su un telefono, di più su uno schermo largo). Per questo `columns` indica solo il numero **massimo** di colonne.

* **Riepilogo** (solo card unica): in alto un riquadro dice «ALLARME IN CORSO» (con settori e zona), «Memoria allarme» oppure «Tutto in ordine» (con lo stato dei settori). Sotto compaiono, solo se servono, le pillole rosse «N guasti» e blu «Info: attenzione». L'allarme non viene ripetuto nelle altre sezioni.
* **Settori compatti**: nome, stato e, se serve, i tag «ALLARME» / «Memoria»; sotto quattro pulsanti a icona (Totale, Perimetrale, Perimetrale istantaneo, Disinserisci) e, solo con allarme o memorie da cancellare, il quinto pulsante rosso di reset.
* **Zone su due livelli**: «Da controllare» (allarme, memoria, non pronte, escluse, in ordine di gravità) e «Pronte» (chip compatti sempre visibili). Le zone non configurate sono nascoste con una nota. Il tocco apre sempre la conferma di esclusione.
* **Sezioni comprimibili** (card unica): tocca l'intestazione di Settori, Zone o Uscite per chiuderla. L'intestazione riporta comunque una riga di stato («1 inserito su 2», «2 da controllare» / «12 pronte», «2 attive su 6»). La scelta è ricordata dal browser.
* **Zone**: tessere grandi con icona, nome, numero e stato.
* **Settori**: un blocco per settore con nome e stato in evidenza, avvisi a tutta larghezza («ALLARME IN CORSO», «Memoria allarme», «Non pronto all'inserimento»), i pulsanti a sole icone delle modalità (Totale, Perimetrale, Perimetrale Istantaneo, Disinserisci; il nome compare tenendo premuto) e il pulsante Reset, evidenziato quando c'è una memoria da cancellare.
* **Guasti** (card unica): sezione sempre chiusa all'apertura della card, con a destra un piccolo badge: verde «OK» se non ci sono anomalie, rosso «Guasto» se almeno un guasto è attivo, grigio «n/d» se i dati non sono disponibili. Aperta, mostra i guasti per tema (Alimentazione e rete, Batteria, Uscite di alimentazione e BUS, Comunicazioni, Wireless e periferiche, Centrale) con «OK» in verde o il numero di guasti in rosso e l'elenco di quelli attivi; toccando un guasto si apre la sua scheda. I flag che non sono guasti (scheda vocale SmartLogos presente, programmazione in corso, manutenzione in corso, connessione Internet attiva) non compaiono nella sezione né nel badge: restano disponibili come normali entità. Compare solo se nelle opzioni hai attivato la lettura dei guasti.
* **Info** (card unica): sezione compatta sotto Guasti, anch'essa sempre chiusa all'apertura, con le informazioni che non sono guasti: scheda vocale SmartLogos (presente/non rilevata), programmazione della centrale (in corso/no), manutenzione (in corso/no), connessione Internet (attiva/assente). Il badge a destra non compare quando tutto è normale ed è blu «Attenzione» quando una voce si trova nello stato da notare: programmazione o manutenzione in corso, connessione Internet assente. Per la scheda SmartLogos non esiste uno stato «normale» noto (dipende dall'impianto), quindi non cambia mai il badge. Se la centrale non è collegata a Internet in modo permanente il badge resterà blu: in tal caso disattiva la sezione dall'editor della card. La sezione compare solo se le relative entità esistono (lettura dei guasti attiva).
* **Uscite**: tessere come le zone; grigio scuro se attiva, trasparente se spenta.

I colori sono stati scurositi leggermente rispetto alla versione precedente, per mantenere un buon contrasto con il testo bianco.

### Card unica «INIM Prime»

Una sola card con le sezioni **Settori**, **Zone** e **Uscite**, aggiungibile dall'editor dashboard cercando «INIM Prime». Dall'editor visuale scegli quali sezioni mostrare e, con le caselle da spuntare, quali settori, zone e uscite visualizzare (nessuna selezione = tutti quelli abilitati nell'integrazione). Conferme e comandi sono gli stessi delle card singole.

```yaml
type: custom:inim-prime-card
title: INIM Prime
show_summary: true       # riquadro di riepilogo in alto
show_partitions: true
show_zones: true
show_outputs: true
show_faults: true        # sezione Guasti per tema
show_info: true          # sezione Info (SmartLogos, programmazione, manutenzione, Internet)
columns_zones: 6         # colonne massime
columns_outputs: 4
show_state: true
# partitions: [alarm_control_panel.…]   # facoltativi: elenchi di entità da mostrare
# zones: [sensor.…]
# outputs: [switch.…]
```

La scelta nell'editor riguarda solo ciò che la card *mostra*. Quali settori, zone e uscite vengono *interrogate* (e per cui esistono i comandi) si decide nelle opzioni dell'integrazione.

## Icona

L'integrazione include il logo INIM (`brand/icon.png` e `brand/logo.png`), mostrato in Impostazioni → Dispositivi e servizi con Home Assistant 2026.3 o successivo.

## Nota sugli indirizzi

La guida elenca i registri come «1» per il settore 1 e «150» per la zona 1. Alcuni gateway Modbus numerano da 0 o da 1: se i valori letti risultano sfalsati di una posizione, imposta **Offset indirizzi** a `-1` (o `1`) nelle opzioni.

## Settori: modalità, allarme e memoria

Per ogni settore abilitato, oltre al sensore e al pannello di comando, vengono creati tre `binary_sensor`: **allarme in corso**, **memoria allarme** e **manomissione**. Il pannello di comando ha l'attributo `mode` (`disarmed`, `away`, `stay`, `instant`) che resta valido anche mentre il settore è in allarme (lo stato del pannello diventa `triggered`). La card dei settori mostra la modalità e, a parte, i badge «ALLARME IN CORSO» e «Memoria allarme».

## Guasti della centrale (registri 5100 / 5102 / 5104)

Nelle opzioni puoi spuntare **«Leggi tutti i guasti»** oppure scegliere solo alcuni guasti dall'elenco. Se ne è selezionato almeno uno vengono create:

* `sensor.inim_prime_guasti_centrale` — numero di guasti attivi, con l'elenco in `active_faults`;
* `binary_sensor.inim_prime_guasti_presenti` — acceso se c'è almeno un guasto;
* un `binary_sensor` per ogni guasto scelto (rete 230V assente, batteria scarica, sovracorrente BUS, manomissione centrale, ecc.).

I 4 flag puramente informativi (presenza smartLogos, programmazione in corso, manutenzione, connessione Internet) sono esposti ma non contano come guasti. Se non selezioni nulla i registri non vengono letti.

## Comandi

Con **«Abilita comandi»** attivo (predefinito) vengono creati, per le sole zone e i soli settori abilitati in lettura:

| Entità | Per | Comando Modbus |
|---|---|---|
| `switch.…_zona_N_esclusione` | ogni zona | Write Single Coil: ON = esclude, OFF = reinserisce (zone T1…: coil 10000+N-1; zone D: 11600+N-1) |
| `alarm_control_panel.…_settore_N_comando` | ogni settore | Write Single Register 20000+N-1: 1 = totale (away), 2 = perimetrale (stay, mappato su «home»), 3 = perimetrale istantaneo (mappato su «night»), 4 = disinserisci |
| `button.…_settore_N_reset` | ogni settore | Write Single Register 20000+N-1 = 5 (reset) |
| `switch.…_uscita_N` | ogni uscita abilitata | Write Single Coil 14000+N-1 (ON/OFF); stato dai registri 3300+N-1 (byte basso ≠ 0 = attiva) |
| `switch.…_uscita_RELAY/OC1/OC2/AUX1/AUX2` | quelle selezionate | Write Single Coil 15505…15509; stato dal registro 4900 (bit 0…4) |

Dopo ogni comando lo stato viene riletto dopo 1 s e ancora dopo 3 s; lo stato di interruttori e uscite viene sempre dalla centrale (registri 3300+ e 4900), mai ipotizzato.

Zone, settori e uscite non abilitati in lettura non hanno comandi. Disattivando l'opzione i comandi vengono rimossi e le uscite restano disponibili in sola lettura come `binary_sensor`.

### Conferma nelle card

La card **INIM Prime - Zone** apre al tocco una finestra di conferma («Escludere la zona N?» / «Reinserire la zona N?») e invia il comando solo dopo il click su «Escludi» / «Reinserisci». Il popup è compatto: titolo e icona info (apre la scheda dell'entità) sulla stessa riga, poi i pulsanti «Annulla» e di azione affiancati. Dopo la conferma i pulsanti vengono sostituiti da «Esecuzione in corso…» con una clessidra animata, finché la centrale non ha eseguito il comando (anche 10 secondi); se il comando fallisce compare l'errore e i pulsanti tornano disponibili.

La card **INIM Prime - Uscite** mostra le uscite come tasselli (blu = attiva, grigio = non attiva); il tocco chiede conferma prima di attivare/disattivare.

La card **INIM Prime - Settori** mostra ogni settore con stato, badge (memoria allarme, manomissione, non pronto) e i pulsanti Totale, Perimetrale, Perimetrale Istantaneo, Disinserisci, Reset: ognuno chiede conferma prima di inviare il comando.

```yaml
type: custom:inim-prime-partitions-card
title: Settori
show_reset: true
# entities:   # facoltativo: elenco di alarm_control_panel.* (default: tutti i settori INIM)
```

> **Attenzione:** la conferma è nelle card. Le entità `switch`, `alarm_control_panel` e `button` possono essere azionate anche da altre dashboard, automazioni o assistenti vocali senza conferma: non esporle agli assistenti vocali se non vuoi comandi accidentali, oppure disattiva «Abilita comandi».

Se i tre registri guasti restituiscono lo stesso valore non nullo (lettura non valida del gateway), i guasti vengono ignorati, le letture successive vengono sospese fino al prossimo ricaricamento e i relativi sensori risultano non disponibili, con un avviso nel log. Con la mappa v3.00 questi registri cadono in un altro punto (4100…): una lettura con tutti i valori uguali a 0x0100 indica la mappa sbagliata.

## Limiti

Non sono ancora implementati gli scenari (registri 5000–5006 e coil 15600–15649) né il livello 0–100 delle uscite analogiche (registri 20400–21904): le uscite sono gestite solo come ON/OFF.
