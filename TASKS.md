# Flower CAD — Task List

An Android app for designing floral arrangements and tracking what the materials cost me.

Status key: `[ ]` not started · `[~]` in progress · `[x]` done

## Phase 0 — Decisions (before any building)

- [x] **Pick the app type.** Installable web app, data stored on the phone.
- [ ] **Pick how items look in a design.** 2D cut-out photos to start, 3D later (see Phase 5).
- [ ] **List what I record for each item type** (confirm or change the drafts below).
  - Flower: name, colour, photo; per purchase: bunches, stems per bunch, price per bunch, tax rate, date bought, supplier
  - Receptacle: name, photo, width/height, price paid, reusable or not
  - Wet foam block: brand/size, price paid per block or per case, blocks per case
- [ ] **Sketch the main screens on paper**: Inventory, Add item, Design canvas, Cost summary.

## Phase 1 — Inventory and money tracking

- [x] Set up the project and get a blank app opening in the PC browser
- [x] Publish the app to GitHub Pages: https://marielabkt.github.io/flower-cad/
- [ ] Install it on my phone from that address and try it with real flowers
- [x] Add an item: take a photo, type the details
- [x] Inventory list with photos, grouped into Flowers / Receptacles / Foam
- [x] Record a purchase (bunches, stems per bunch, price per bunch, tax rate) and work out cost per stem / per block including tax
- [x] Purchase history per item, showing what I paid each time
- [x] Show cost per stem and how much is left in stock for each item
- [x] Spending tab: total money spent across everything
- [x] Edit and delete items and purchases
- [x] Data saved on the device and still there after closing the app
- [x] Backup button: save everything (records and photos) to one file, and restore from it

## Phase 2 — Scanning

- [x] Camera capture: "Take photo" opens the phone's own camera
- [x] Remove the photo background so the flower/vase becomes a clean cut-out
- [x] Crop and straighten the cut-out (trimmed automatically; turn and straighten by hand)
- [ ] Touch-up brush to erase or restore parts the automatic cut-out got wrong
- [ ] (Optional) AI suggests the flower name from the photo

## Phase 3 — Design canvas

- [ ] New arrangement: pick a receptacle as the base
- [ ] Place foam blocks in the receptacle
- [ ] Drag flowers from inventory onto the canvas
- [ ] Move, resize, rotate, and layer (send behind / bring in front)
- [ ] Duplicate and delete pieces, undo / redo
- [ ] Save, reopen, and copy arrangements

## Phase 4 — Arrangement cost

- [ ] Running list of what is in the design: stems per flower, blocks, receptacle
- [ ] Material cost total, updating live as I add or remove pieces
- [ ] Partial foam blocks (half or quarter block)
- [ ] Choose whether a reusable receptacle counts toward the cost
- [ ] "I made this" button: subtract the used materials from stock
- [ ] Share or export the design picture with the cost breakdown

## Phase 5 — Later ideas

- [ ] 3D receptacles and foam blocks built from measurements
- [ ] 3D flowers generated from photos by an AI service (paid, needs internet)
- [ ] Rotate the arrangement to view it from all sides
- [ ] Cloud sync between phone and other devices (free tier of a hosted database)
- [ ] Spending reports by month or by supplier
- [ ] Flower waste / spoilage tracking
