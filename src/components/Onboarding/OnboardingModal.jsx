import React, { useState, useEffect } from 'react';
import './OnboardingModal.css';
import Icon from '../Icon';

const OnboardingModal = () => {
    const [showModal, setShowModal] = useState(false);

    useEffect(() => {
        // Check if user has already seen the onboarding
        const hasSeenOnboarding = localStorage.getItem('json-trace-onboarding-seen');

        if (!hasSeenOnboarding) {
            // Delay slightly for smooth entrance after app load
            const timer = setTimeout(() => {
                setShowModal(true);
            }, 500);
            return () => clearTimeout(timer);
        }
    }, []);

    const handleClose = () => {
        // Save to localStorage so it doesn't show again
        localStorage.setItem('json-trace-onboarding-seen', 'true');
        setShowModal(false);
    };

    if (!showModal) return null;

    return (
        <div className="onboarding-overlay" onClick={handleClose}>
            <div
                className="onboarding-modal"
                role="dialog"
                aria-labelledby="onboarding-title"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="modal-header">
                    <h1 className="modal-title" id="onboarding-title">JSON Trace</h1>
                    <p className="modal-subtitle">
                        Paste JSON on the left and read it as a graph or a tree on the right
                    </p>
                </div>

                {/* A small slice of the real graph: nodes striped by type */}
                <div className="onboarding-preview" aria-hidden="true">
                    <div className="op-node op-object">user {'{}'}</div>
                    <div className="op-children">
                        <div className="op-node t-string">name: Ada Lovelace</div>
                        <div className="op-node t-number">born: 1815</div>
                        <div className="op-node t-boolean">verified: true</div>
                    </div>
                </div>

                <ul className="onboarding-features">
                    <li>
                        <Icon name="route" />
                        <span><strong>Visualize</strong> every key as a node, tinted by type</span>
                    </li>
                    <li>
                        <Icon name="search" />
                        <span><strong>Search</strong> keys and values across the whole document</span>
                    </li>
                    <li>
                        <Icon name="download" />
                        <span><strong>Export HD</strong> the graph as a 2x PNG</span>
                    </li>
                </ul>

                <button className="start-btn" onClick={handleClose}>
                    Open the editor
                </button>
            </div>
        </div>
    );
};

export default OnboardingModal;
