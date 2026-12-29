import { useEffect, useRef } from 'react'
import { Link } from 'react-router'

import { usePageTitle } from '#src/components/use-page-title'

import styles from './terms.module.css'

/** Условия использования. */
export const TermsPage = () => {
  const heading = useRef<HTMLHeadingElement>(null)

  usePageTitle('Terms of use')
  useEffect(() => heading.current?.focus(), [])

  return (
    <main className={styles.page}>
      <article className={styles.text}>
        <h1 ref={heading} tabIndex={-1}>
          Terms of use
        </h1>
        <p>
          Every mask here is the work of its author, and the author keeps all rights to it. By using this site, you
          agree to these terms.
        </p>

        <h2>What you can do</h2>
        <p>Look at the masks on this site as much as you like, and share links to it.</p>

        <h2>What you need permission for</h2>
        <p>Without the author’s consent, you may not:</p>
        <ul role="list">
          <li>download or copy the models and pictures;</li>
          <li>print the masks or make them in any other way;</li>
          <li>sell or publish them, or use them in your own work;</li>
          <li>use them to train AI models or add them to datasets.</li>
        </ul>

        <h2>How the models are protected</h2>
        <p>
          Models open through temporary links that stop working after a while. Please do not try to get around this
          protection.
        </p>
      </article>
      <Link to="/">All masks</Link>
    </main>
  )
}
