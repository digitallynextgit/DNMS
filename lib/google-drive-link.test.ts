import { describe, expect, it } from "vitest"
import { DriveLinkError, parseDriveFolderUrl } from "./google-drive-link"

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345"

function errorOf(input: string): string {
  try {
    parseDriveFolderUrl(input)
  } catch (e) {
    expect(e).toBeInstanceOf(DriveLinkError)
    return (e as Error).message
  }
  throw new Error(`expected "${input}" to be rejected`)
}

describe("parseDriveFolderUrl", () => {
  it("reads a plain folder link", () => {
    expect(parseDriveFolderUrl(`https://drive.google.com/drive/folders/${ID}`)).toEqual({
      folderId: ID,
    })
  })

  it("ignores sharing params and a trailing slash", () => {
    expect(
      parseDriveFolderUrl(`https://drive.google.com/drive/folders/${ID}/?usp=sharing`),
    ).toEqual({ folderId: ID })
  })

  it("reads links with a signed-in account number", () => {
    expect(
      parseDriveFolderUrl(`https://drive.google.com/drive/u/1/folders/${ID}?usp=drive_link`),
    ).toEqual({ folderId: ID })
  })

  it("keeps the resource key, in any casing", () => {
    expect(
      parseDriveFolderUrl(`https://drive.google.com/drive/folders/${ID}?resourcekey=0-abc_DEF`),
    ).toEqual({ folderId: ID, resourceKey: "0-abc_DEF" })
    expect(
      parseDriveFolderUrl(`https://drive.google.com/drive/folders/${ID}?resourceKey=0-xyz`),
    ).toEqual({ folderId: ID, resourceKey: "0-xyz" })
  })

  it("drops a resource key with characters a key never has", () => {
    expect(
      parseDriveFolderUrl(`https://drive.google.com/drive/folders/${ID}?resourcekey=a%20b`),
    ).toEqual({ folderId: ID })
  })

  it("reads open?id= and folderview?id= links", () => {
    expect(parseDriveFolderUrl(`https://drive.google.com/open?id=${ID}`)).toEqual({
      folderId: ID,
    })
    expect(
      parseDriveFolderUrl(`https://drive.google.com/folderview?id=${ID}&resourcekey=0-k`),
    ).toEqual({ folderId: ID, resourceKey: "0-k" })
  })

  it("reads an old #folders link", () => {
    expect(parseDriveFolderUrl(`https://drive.google.com/drive/#folders/${ID}`)).toEqual({
      folderId: ID,
    })
  })

  it("accepts a link without https:// and with spaces around it", () => {
    expect(parseDriveFolderUrl(`  drive.google.com/drive/folders/${ID}  `)).toEqual({
      folderId: ID,
    })
  })

  it("accepts a bare folder id", () => {
    expect(parseDriveFolderUrl(ID)).toEqual({ folderId: ID })
  })

  it("rejects an empty link", () => {
    expect(errorOf("   ")).toMatch(/Paste the link/)
  })

  it("rejects a single-file link", () => {
    expect(errorOf(`https://drive.google.com/file/d/${ID}/view?usp=sharing`)).toMatch(/single file/)
    expect(errorOf(`https://drive.google.com/uc?id=${ID}&export=download`)).toMatch(/single file/)
    expect(errorOf(`https://drive.usercontent.google.com/download?id=${ID}`)).toMatch(/single file/)
  })

  it("rejects Google Docs and Google Photos links with their own message", () => {
    expect(errorOf(`https://docs.google.com/spreadsheets/d/${ID}/edit`)).toMatch(/Google Docs/)
    expect(errorOf("https://photos.app.goo.gl/AbCdEf123")).toMatch(/Google Photos/)
  })

  it("rejects links that are not Google Drive", () => {
    expect(errorOf(`https://example.com/drive/folders/${ID}`)).toMatch(/Google Drive folder link/)
    expect(errorOf(`https://drive.google.com.evil.example/drive/folders/${ID}`)).toMatch(
      /Google Drive folder link/,
    )
    expect(errorOf(`ftp://drive.google.com/drive/folders/${ID}`)).toMatch(
      /Google Drive folder link/,
    )
    expect(errorOf("not a link at all")).toMatch(/Google Drive folder link/)
  })

  it("rejects Drive pages that name no folder", () => {
    expect(errorOf("https://drive.google.com/drive/my-drive")).toMatch(/doesn't point to a folder/)
    expect(errorOf("https://drive.google.com/drive/folders/short")).toMatch(
      /doesn't point to a folder/,
    )
  })
})
