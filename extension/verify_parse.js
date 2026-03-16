const fs = require('fs');
const jsdom = require("jsdom");
const { JSDOM } = jsdom;

const html = fs.readFileSync('mock_reins.html', 'utf8');
const dom = new JSDOM(html);
const document = dom.window.document;

function parseReinsGrid() {
    const rows = document.querySelectorAll('.p-table-body-row');
    const results = [];

    rows.forEach(row => {
        const items = row.querySelectorAll('.p-table-body-item');
        const data = {};

        items.forEach(item => {
            const style = item.getAttribute('style') || "";
            const text = item.textContent.trim();

            if (!text) return;

            // Map based on Grid Column/Row positions (Visual Analysis)

            // ID: Row 1, Col 2
            if (style.includes('grid-row-start: 1') && style.includes('grid-column: 2')) {
                data.id = text;
            }
            // Address: Row 1, Col 13
            if (style.includes('grid-row-start: 1') && style.includes('grid-column: 13')) {
                data.address = text;
            }
            // Price: Row 2, Col 5
            if (style.includes('grid-row-start: 2') && style.includes('grid-column: 5')) {
                data.price = text;
            }
            // Area: Row 1, Col 10
            if (style.includes('grid-row-start: 1') && style.includes('grid-column: 10')) {
                data.area = text;
            }
            // Building Name: Row 2, Col 13
            // Note: snippet shows 'grid-row-start: 2; grid-column: 13 / span 6;' for Building Name
            if (style.includes('grid-row-start: 2') && style.includes('grid-column: 13')) {
                data.building_name = text;
            }
            // Built Year: Row 5, Col 5
            if (style.includes('grid-row-start: 5') && style.includes('grid-column: 5')) {
                data.built_year = text;
            }
        });

        if (data.id) {
            results.push(data);
        }
    });

    return results;
}

const data = parseReinsGrid();
console.log(JSON.stringify(data, null, 2));
