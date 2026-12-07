# Imported Gliffy payload schema evidence

Gluffy uses its own [native active model](NATIVE_MODEL.md) and versioned [`.gluffy` file envelope](GLUFFY_FORMAT.md). This document records legacy import schema evidence only; it is not the native model specification.

These are observed JSON structures, not a complete or official Gliffy format specification. Public exports were inspected for field structure only. No diagram assets, logos, customer content, or vendor stencil artwork were copied into this project. Gluffy generates its own graphics.

## Sources inspected

- [Docker networking export, `engine_on_net.gliffy`](https://github.com/portworx/docker_v1.9.0/blob/cc207aa136fd5e01164d245de94fb900ca7212a2/docs/userguide/networking/images/engine_on_net.gliffy): version 1.3; native SVG objects, embedded resources, groups, layers, labels, and attached lines.
- [Nagios installation export, `installation.gliffy`](https://github.com/surajn222/Nagios-Installation/blob/master/installation.gliffy): version 1.1; raster image data URLs and native `Image` graphic fields. The source's artwork is not included here.
- [Historical draw.io `Graphic.java`](https://github.com/languitar/drawio-batch/blob/master/drawio/src/main/java/com/mxgraph/io/gliffy/model/Graphic.java): primary importer implementation distinguishes `Svg`, `Image`, `Shape`, `Text`, and `Line`; SVG has `embeddedResourceId`, image has `url`.
- [Historical draw.io `EmbeddedResources.java`](https://github.com/languitar/drawio-batch/blob/master/drawio/src/main/java/com/mxgraph/io/gliffy/model/EmbeddedResources.java): resource lookup by integer `id`, with `mimeType` and string `data`.
- [Historical draw.io SVG/image conversion](https://github.com/languitar/drawio-batch/blob/master/drawio/src/main/java/com/mxgraph/io/gliffy/importer/GliffyDiagramConverter.java#L808): images use their data URL; SVGs retrieve raw XML text from the referenced resource and encode it for rendering.

The importer corroborates the exported structures. Its interpretation alone does not demonstrate visual import fidelity.

## SVG resources

Observed native object shape (numbers below are illustrative; the XML is an original minimal example):

```json
{
  "id": 1,
  "uid": "com.gliffy.shape.basic.basic_v1.default.svg",
  "x": 10, "y": 20, "width": 100, "height": 100,
  "rotation": 0, "order": 0,
  "lockAspectRatio": true, "lockShape": false,
  "graphic": {
    "type": "Svg",
    "Svg": {
      "embeddedResourceId": 0,
      "strokeWidth": 2, "strokeColor": "#000000",
      "dropShadow": false, "shadowX": 0, "shadowY": 0
    }
  }
}
```

The referenced document-level resource is stored as raw SVG XML text, not a data URL or base64 string:

```json
{
  "embeddedResources": {
    "index": 1,
    "resources": [{
      "id": 0, "mimeType": "image/svg+xml",
      "data": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 100 100\"><path d=\"M10 10L90 90\" stroke=\"#000000\"/></svg>",
      "width": 100, "height": 100, "x": 0, "y": 0
    }]
  }
}
```

The inspected export has nonzero resource offsets and fractional resource bounds. Their complete positioning semantics have not been established. Gluffy-generated resources use a zero origin and their own viewport dimensions. `index` was one greater than the sole resource's ID in that export; imported unknown fields and resources must remain intact.

The import adapter retains this resource representation, including unknown resource fields. Native-v2 resource records retain its established field layout for compatibility. Rendering passes through Gluffy's safe local SVG handling; an imported ownership marker is not permission to execute markup or load network resources. Resource XML must be regenerated after editable library styles or table contents change before the document is saved, so external readers see those edits.

## Raster images

The inspected export uses `uid: "com.gliffy.shape.basic.basic_v1.default.image"` and:

```json
{
  "graphic": {
    "type": "Image",
    "Image": {
      "url": "data:image/png;base64,...",
      "strokeWidth": 2, "strokeColor": "#000000",
      "dropShadow": false, "shadowX": 0, "shadowY": 0
    }
  }
}
```

The ellipsis is explanatory and is not a valid image. Imported remote image URLs must not be fetched automatically. Local image insertion supplies a validated embedded image rather than an external URL.

## Groups and local coordinates

Native groups use `uid: "com.gliffy.shape.basic.basic_v1.default.group"`, ordinary object bounds/rotation, and a `children` array. Their `graphic` is absent in the version 1.3 export; older public exports also show `graphic: null`. There is no observed `graphic.type: "Group"` enum. The import adapter translates the source UID to a native-v2 group identifier; the retained null graphic and child layout remain lossless.

Children carry local coordinates. For example the inspected group at `(1, 93.52)` has a child at `(23, 0)`, placing that child at `(24, 93.52)` before rotation. Group transforms must compose ancestor translations and rotations. A supported child must not be silently edited through an unknown, locked, or otherwise unsupported parent. Gluffy's batch operations check the complete affected subtree and dependent connectors before committing a mutation; the older direct object mutators reject group edits.

Exact native groups are editable only when their descendants are supported. Unknown children stay preserved and block unsafe group operations. Unknown fields and resources remain the source document's data.

## Verification boundary

Node tests cover preservation, supported field edits, group operations, connector references, resource generation, and rejection of unsafe content. They establish structural JSON behavior and local rendering contracts. They do not establish full visual import fidelity. Compare representative imported diagrams against reference images from the source application, then edit, save as `.gluffy` and reopen in Gluffy. No source-format exporter is provided.
