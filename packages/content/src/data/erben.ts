/**
 * Die vier Erben – vorgefertigte Figuren des One-Shots „Die letzte Seite“ (Phase 3, E-52).
 * Quelle: Vault `One-Shot/Erben/*.md`. Gemeinsam mit dem Autor entworfen (2026-11-30).
 *
 * Stufe 38, fortgeschrittene Klasse. Werte auf Stufe 38 ergeben sich aus Basis + Wachstum
 * entlang des Klassenpfads (Erwartungswert), siehe `figurEinheit` in units.ts.
 */
import type { z } from 'zod'
import type { FigurSchema } from '../schemas.ts'

type In = z.input<typeof FigurSchema>
type S = In['basis']
const st = (hp: number, str: number, mag: number, spd: number, dex: number, def: number, res: number, lck: number, cha: number): S => ({
  hp, str, mag, spd, dex, def, res, lck, cha,
})

export const erben: In[] = [
  {
    id: 'ysolde',
    name: 'Ysolde Hald',
    titel: 'Die Stimme',
    beschreibung: 'Die Älteste. Wunsch. Trägt die anderen und Lios Laute mit der gerissenen Saite.',
    pfad: ['novize', 'saenger', 'stimme', 'erste_stimme'],
    stufe: 38,
    // +12: Mag 2, Spd 2, Dex 2, Res 2, Cha 4
    basis: st(18, 4, 6, 6, 6, 4, 6, 4, 8),
    wachstum: st(60, 5, 50, 40, 40, 15, 40, 35, 65),
    anlagen: { wissen: 4, weisheit: 3, wille: 2, wunsch: 7 },
    persoenlich: 'regieanweisung',
    raenge: { wunschmagie: 'B', schwert: 'C' },
    inventar: ['dolchpaar', 'heiltrank'],
    waffe: 'morgenlicht',
    kampfkuenste: ['zornesschlag', 'nebelschlitzer', 'tiefer_fall'],
    ausgeruestet: ['dramatischer_effekt_plus', 'lied_des_mutes', 'magiegrundlagen', 'rang_wunschmagie_b', 'rang_schwert_c'],
    tierform: 'Spatz',
    steckbrief: {
      alter: '24 Jahre',
      geburtstag: '21. März',
      groesse: '1,68 m',
      mag: ['Sonnenaufgänge, auch die erfundenen', 'wenn alle schlafen und keiner fehlt', 'Lios Laute'],
      magNicht: ['Stille', 'Fragen, auf die sie keine gute Antwort hat', 'warten müssen'],
      familie: 'Die Älteste; Tochter von Lio und Jorin',
      herkunft: 'Haus Hald',
      zitat: 'Mama hat gesagt, solange einer singt, ist die Welt nicht fertig. Ich singe seit zwei Jahren allein.',
      geschichte: [
        { wann: 'Kindheit', text: 'Lernt von Lio, Träumerin der Gilde, Stimme und Lieder.' },
        { wann: 'vor 2 Jahren', text: 'Lio erstarrt auf einer Glasbrücke in Vireth, als sie Ysolde zurückhalten will. Ysolde läuft weiter und verzeiht es sich nie.' },
        { wann: 'heute', text: 'Trägt die anderen und singt allein weiter.' },
      ],
      interessen: ['Lieder', 'Lios Wiegenlied'],
      wichtig: [
        { name: 'Lios Laute', text: 'Eine Saite gerissen; Ysolde hat sie nie ersetzt.' },
        { name: 'Gepresstes Blatt', text: 'Aus den Träumergärten.' },
      ],
    },
  },
  {
    id: 'bram',
    name: 'Bram Hald',
    titel: 'Der Schild',
    beschreibung: 'Der Zweite. Wille. Jorins Rüstung, Jorins Schwert, die Laterne mit der letzten Glut von Korth.',
    pfad: ['rekrut', 'speertraeger', 'waechter', 'bastion'],
    stufe: 38,
    // +12: HP 2 (= +4), Str 4, Def 4, Cha 2
    basis: st(22, 8, 4, 4, 4, 8, 4, 4, 6),
    wachstum: st(90, 60, 5, 20, 40, 60, 25, 25, 25),
    anlagen: { wissen: 2, weisheit: 3, wille: 8, wunsch: 3 },
    persoenlich: 'waechterpflicht',
    raenge: { schwert: 'B', lanze: 'B', axt: 'D' },
    inventar: ['jorins_grossschwert', 'silberlanze', 'wurfspeer', 'laterne'],
    kampfkuenste: ['vorhutspeer', 'flammenhieb', 'ruestungsriss', 'sturmlanze', 'wendige_klinge'],
    ausgeruestet: ['vergeltungsschlag_plus', 'grosser_konter', 'verteidigungsgrundlagen', 'rang_lanze_b', 'rang_schwert_b'],
    tierform: 'Eichhörnchen',
    steckbrief: {
      alter: '22 Jahre',
      geburtstag: '9. November',
      groesse: '1,91 m',
      mag: ['klare Aufgaben', 'die Rüstung pflegen, Schraube für Schraube', 'Ysoldes Singen (sagt er nie)'],
      magNicht: ['Fragen nach dem Warum', 'Türen, die er nicht halten kann', 'Osrics Namen hören'],
      interessen: ['Schmieden und Ausbessern', 'Wachrunden'],
      familie: 'Der Zweite; Sohn von Lio und Jorin',
      herkunft: 'Korth',
      zitat: 'Vater hat gesagt: Halte, bis es nichts mehr zu halten gibt. Dann lauf. Ich bin gelaufen.',
      geschichte: [
        { wann: 'Kindheit', text: 'Jorin, Wächter des Ordens in Korth, lehrt ihn zu stehen und zu schützen; Osric bringt ihm das Schwerthalten bei.' },
        { wann: 'vor 5 Jahren', text: 'Jorin hält das letzte Tor von Korth und befiehlt Bram, mit der Glut zu fliehen. Bram gehorcht.' },
        { wann: 'heute', text: 'Hält durch, weil jemand durchhalten muss, und hat vergessen, wofür.' },
      ],
      wichtig: [
        { name: 'Jorins Rüstung', text: 'An den Schultern grob umgeschmiedet, voller Schrammen.' },
        { name: 'Laterne der Ewigen Flamme', text: 'Die letzte Glut von Korth.' },
        { name: 'Jorins Prüfungsabzeichen', text: 'Zerbrochen.' },
        { name: 'Holzspatz', text: 'Geschnitzt; ein Geschenk des Vaters, als Bram sechs war.' },
      ],
    },
  },
  {
    id: 'nima',
    name: 'Nima Hald',
    titel: 'Die Klinge',
    beschreibung: 'Die Dritte. Wunsch und Wille, beides misstrauisch. Klingen aus Gedanken, sich selbst beigebracht.',
    pfad: ['rekrut', 'klingenlaeufer', 'spaeher', 'schattenklinge'],
    stufe: 38,
    // +12: HP 1 (= +2), Mag 1, Spd 4, Dex 4, Lck 2
    basis: st(20, 4, 5, 8, 8, 4, 4, 6, 4),
    wachstum: st(60, 30, 35, 65, 60, 20, 20, 45, 15),
    anlagen: { wissen: 4, weisheit: 5, wille: 5, wunsch: 2 },
    persoenlich: 'rasanter_angriff',
    zusatzFaehigkeiten: ['unberechenbar'],
    raenge: { schwert: 'B', wunschmagie: 'C' },
    inventar: ['seelenklinge', 'dolchpaar'],
    kampfkuenste: ['flammenhieb', 'hexklinge', 'himmelsspalter', 'tiefer_fall', 'zornesschlag'],
    ausgeruestet: ['beschleunigen_plus', 'kampfgrundlagen', 'im_schatten', 'rang_schwert_b', 'rang_wunschmagie_c'],
    tierform: 'Maus',
    steckbrief: {
      alter: '19 Jahre',
      geburtstag: '2. Februar',
      groesse: '1,64 m',
      mag: ['das Dach bei Nacht', 'Tavis Fragen', 'Kämpfe, die keiner von ihr erwartet'],
      magNicht: ['Verstecken', 'Vorsicht als Ausrede', 'wenn jemand ihre Narben zählt'],
      familie: 'Die Dritte; Tochter von Lio und Jorin',
      herkunft: 'Haus Hald',
      zitat: 'Ihr wartet alle darauf, dass es aufhört. Ich warte nicht.',
      geschichte: [
        { wann: 'vor 5 Jahren', text: 'Bram kommt allein aus Korth zurück. Nima steigt in derselben Nacht aufs Dach und versucht, eine Klinge zu denken.' },
        { wann: 'vor 4 Jahren', text: 'Nach einem Jahr jede Nacht hält zum ersten Mal eine gedachte Klinge.' },
        { wann: 'heute', text: 'Greift die Geschriebenen an, wenn die anderen sich verstecken.' },
      ],
      interessen: ['Klingen aus Gedanken', 'nachts auf dem Dach üben'],
      wichtig: [
        { name: 'Papas Wetzstein', text: 'Für Klingen, die keinen brauchen; sie schleift trotzdem.' },
        { name: 'Glasscherbe', text: 'Mit eingetrocknetem Blut; jede Nacht in der Faust gehalten, bis die erste Klinge hielt.' },
        { name: 'Diebeswerkzeug', text: '' },
      ],
    },
  },
  {
    id: 'tavi',
    name: 'Tavi Hald',
    titel: 'Der Sternenleser',
    beschreibung: 'Der Jüngste. Weiß nicht, ob er Wunsch oder Wille ist. Kennt jeden Stern; will einmal etwas sehen, das niemand vorhergesagt hat.',
    pfad: ['novize', 'wunschlehrling', 'sternendeuter', 'sternenleser'],
    stufe: 38,
    // +12: HP 1 (= +2), Mag 4, Spd 1, Res 3, Lck 3
    basis: st(20, 4, 8, 5, 4, 4, 7, 7, 4),
    wachstum: st(65, 5, 60, 35, 35, 20, 45, 55, 30),
    anlagen: { wissen: 4, weisheit: 7, wille: 2, wunsch: 3 },
    persoenlich: 'gnadenlicht',
    raenge: { wunschmagie: 'B', stab: 'B' },
    inventar: ['heiltrank'],
    waffe: 'morgenlicht',
    kampfkuenste: [],
    ausgeruestet: ['gabe_des_glaubens_plus', 'magiegrundlagen', 'bindung_dex', 'rang_wunschmagie_b', 'rang_stab_b'],
    tierform: 'Streunerkatze',
    steckbrief: {
      alter: '15 Jahre',
      geburtstag: '14. August',
      groesse: '1,62 m',
      mag: ['Sternschnuppen', 'Dinge, die keiner vorhergesagt hat', 'Brams Schultern als Aussichtsturm'],
      magNicht: ['den weißen Himmel bei Tag', 'Wiederholungen', 'wenn die anderen ihn schonen'],
      familie: 'Der Jüngste; Sohn von Lio und Jorin',
      herkunft: 'Haus Hald',
      zitat: 'Die Sterne bewegen sich noch. Ich glaube, sie sind zu weit weg, als dass er sie erreichen könnte.',
      geschichte: [
        { wann: 'Geburt', text: 'Geboren, als die Herkunft schon frei war. Hat nie einen Sonnenaufgang gesehen.' },
        { wann: 'Kindheit', text: 'Versteckt sich als kleine graue Katze; die Geschriebenen finden ihn nie.' },
        { wann: 'vor 3 Nächten', text: 'Sieht ein blaugrünes Glimmen auf der Spitze des Herzlichts.' },
      ],
      interessen: ['Sterne', 'Sternbilder'],
      wichtig: [
        { name: 'Sternenkarte', text: 'Auf Lios altem Gildenschal, von Tavi bestickt.' },
        { name: 'Stück Glas', text: 'Spiegelt einen Stern, wenn man es dreht.' },
        { name: 'Holzschild', text: '' },
      ],
    },
  },
]
