# Labelled test set for extraction accuracy

Put your RFQ documents in a folder with one `labels.json`, then run:

```bash
npm run accuracy --workspace backend -- "C:/path/to/folder"
```

Without a folder it uses this one, which holds a single example. Real numbers need `AI_MODE=live`
and an `ANTHROPIC_API_KEY`; each run then sends the documents to Claude and costs tokens. Nothing is
written to a database.

## labels.json

```json
{
  "cases": [
    {
      "file": "customer-rfq-1.pdf",
      "lines": [
        {
          "line_no": "10",
          "short_description": "Ball valve 2in 600#",
          "quantity": "4",
          "uom": "PCS",
          "currency": null,
          "manufacturers": "Cameron | T31\nVelan | F10"
        }
      ]
    }
  ]
}
```

- `file` is relative to `labels.json`.
- Label every line of the document, exactly as printed.
- Keys are the field keys of the RFQ templates: `line_no`, `short_description`, `product_name`,
  `technical_specification`, `quantity`, `uom`, `currency`, `manufacturers`, or any other catalogue key.
- `null` means the document does not state it. A value read there counts as **invented**.
- Leave a key out to not score it.
- `manufacturers` has one `name | part number` per line of text.

## What is counted

A field is correct when the value is the same, ignoring upper case, spacing, `1,000` against
`1000` and the way a unit is written (`pc`, `PCS`), or when it was rightly left empty. The report also counts fields that are missing, wrong and
invented. Extra lines count as invented. The target is 95%. It is a report and never fails a build.
