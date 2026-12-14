# Widgets

{{rill:badges}}

## Usage

| Widget | Purpose            |
| ------ | ------------------ |
| Dialog | Ask for a decision |
| Banner | Show a status      |

![A widget preview](https://placehold.co/600x200.png?text=Widgets)

## Install

```sh
bun add @acme/widgets
```

## Design notes

<details>
<summary>Rendering and accessibility</summary>

Widgets define their state independently of rendering. The calling application
controls initial focus and supplies the labels shown by the widget. It can
choose which states to persist and can restore them before rendering the next
view.

To integrate a dialog, start with keyboard navigation and test focus
restoration after dismissal. Add visual styling once the interaction works
with the host application's input and navigation conventions.

</details>

## Supported version

This guide covers {{rill:version}}.
